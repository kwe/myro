//! Reads draw.io (diagrams.net) files: plain or compressed `<mxfile>` documents, or a bare `<mxGraphModel>`.

use std::borrow::Cow;
use std::collections::HashMap;
use std::io::Read;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use flate2::read::DeflateDecoder;
use percent_encoding::percent_decode_str;
use roxmltree::{Document, Node as XmlNode};

use super::{Arrow, Diagram, Edge, Kind, MAX_ELEMENTS, Node, text_width, too_big};

/// Guards against a small compressed page that inflates into something enormous.
const MAX_INFLATED: u64 = 4 * 1024 * 1024;

const NOT_DRAWIO: &str = "That doesn't look like a draw.io diagram.";

pub fn parse(source: &str) -> Result<Diagram, String> {
    let model = graph_model(source)?;
    let document = Document::parse(&model).map_err(|_| NOT_DRAWIO.to_string())?;
    let cells = cells(&document)?;

    Ok(build(&cells))
}

/// The XML of the first page's `<mxGraphModel>`, inflating it when draw.io saved it compressed.
fn graph_model(source: &str) -> Result<Cow<'_, str>, String> {
    let document = Document::parse(source).map_err(|_| NOT_DRAWIO.to_string())?;
    let root = document.root_element();

    if root.has_tag_name("mxGraphModel") {
        return Ok(Cow::Borrowed(source));
    }

    let diagram = root
        .descendants()
        .find(|node| node.has_tag_name("diagram"))
        .ok_or_else(|| NOT_DRAWIO.to_string())?;

    if let Some(model) = diagram.children().find(|node| node.has_tag_name("mxGraphModel")) {
        return Ok(Cow::Owned(source[model.range()].to_string()));
    }

    let compressed = diagram.text().map(str::trim).unwrap_or_default();

    if compressed.is_empty() {
        return Err("That draw.io file has an empty page.".into());
    }

    inflate(compressed).map(Cow::Owned)
}

/// draw.io compresses a page as base64(deflate(encodeURIComponent(xml))).
fn inflate(compressed: &str) -> Result<String, String> {
    let unreadable = || "We couldn't read that compressed draw.io page.".to_string();
    let bytes = STANDARD
        .decode(compressed.split_whitespace().collect::<String>())
        .map_err(|_| unreadable())?;

    let mut encoded = String::new();
    DeflateDecoder::new(bytes.as_slice())
        .take(MAX_INFLATED)
        .read_to_string(&mut encoded)
        .map_err(|_| unreadable())?;

    percent_decode_str(&encoded)
        .decode_utf8()
        .map(|xml| xml.into_owned())
        .map_err(|_| unreadable())
}

#[derive(Debug, Default)]
struct Cell {
    id: String,
    parent: Option<String>,
    value: String,
    style: HashMap<String, String>,
    vertex: bool,
    edge: bool,
    source: Option<String>,
    target: Option<String>,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

fn cells(document: &Document) -> Result<Vec<Cell>, String> {
    let mut cells = Vec::new();

    for node in document.descendants().filter(|node| node.has_tag_name("mxCell")) {
        // Every page has a couple of layer cells and labels can be cells too, so allow some slack before giving up.
        if cells.len() > MAX_ELEMENTS * 2 {
            return Err(too_big());
        }
        cells.extend(cell(node));
    }

    Ok(cells)
}

fn cell(node: XmlNode) -> Option<Cell> {
    // Cells with custom properties are wrapped in <UserObject> or <object>, which hold the id and label.
    let wrapper = node
        .parent_element()
        .filter(|parent| parent.has_tag_name("UserObject") || parent.has_tag_name("object"));
    let id = wrapper.and_then(|w| w.attribute("id")).or(node.attribute("id"))?;
    let value = wrapper
        .and_then(|w| w.attribute("label"))
        .or(node.attribute("value"))
        .unwrap_or_default();
    let style = style(node.attribute("style").unwrap_or_default());
    let geometry = node
        .children()
        .find(|child| child.has_tag_name("mxGeometry") && child.attribute("as") == Some("geometry"));
    let number = |name: &str| {
        geometry
            .and_then(|g| g.attribute(name))
            .and_then(|v| v.parse::<f64>().ok())
            .filter(|v| v.is_finite())
            .unwrap_or(0.0)
    };
    let text = if style.get("html").is_some_and(|v| v == "1") {
        html_to_text(value)
    } else {
        value.trim().to_string()
    };

    Some(Cell {
        id: id.to_string(),
        parent: node.attribute("parent").map(str::to_string),
        value: text,
        vertex: node.attribute("vertex") == Some("1"),
        edge: node.attribute("edge") == Some("1"),
        source: node.attribute("source").map(str::to_string),
        target: node.attribute("target").map(str::to_string),
        x: number("x"),
        y: number("y"),
        w: number("width"),
        h: number("height"),
        style,
    })
}

/// Splits `rounded=1;whiteSpace=wrap;ellipse;` into a map; bare words like `ellipse` map to "".
fn style(style: &str) -> HashMap<String, String> {
    style
        .split(';')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once('=') {
            Some((key, value)) => (key.trim().to_string(), value.trim().to_string()),
            None => (part.to_string(), String::new()),
        })
        .collect()
}

fn build(cells: &[Cell]) -> Diagram {
    let by_id: HashMap<&str, &Cell> = cells.iter().map(|cell| (cell.id.as_str(), cell)).collect();
    let mut diagram = Diagram::default();
    let mut node_index = HashMap::new();
    let mut edge_labels: HashMap<&str, String> = HashMap::new();

    for cell in cells.iter().filter(|cell| cell.vertex) {
        let parent = cell.parent.as_deref().and_then(|id| by_id.get(id));

        // Text placed on a line is a child vertex of the edge.
        if let Some(edge) = parent.filter(|parent| parent.edge) {
            if !cell.value.is_empty() {
                edge_labels
                    .entry(edge.id.as_str())
                    .or_insert_with(|| cell.value.clone());
            }
            continue;
        }

        let Some(kind) = kind(&cell.style) else {
            continue;
        };
        let (dx, dy) = offset(cell, &by_id);
        let font_size = cell.style.get("fontSize").and_then(|v| v.parse::<f64>().ok());
        let mut w = cell.w;
        let mut h = cell.h;

        if w <= 0.0 || h <= 0.0 {
            w = text_width(&cell.value, font_size.unwrap_or(12.0)).max(120.0);
            h = 60.0;
        }

        node_index.insert(cell.id.as_str(), diagram.nodes.len());
        diagram.nodes.push(Node {
            kind,
            x: cell.x + dx,
            y: cell.y + dy,
            w,
            h,
            text: cell.value.clone(),
            fill: cell.style.get("fillColor").cloned(),
            stroke: cell.style.get("strokeColor").cloned(),
            font_size,
        });
    }

    for cell in cells.iter().filter(|cell| cell.edge) {
        let (Some(&source), Some(&target)) = (
            cell.source.as_deref().and_then(|id| node_index.get(id)),
            cell.target.as_deref().and_then(|id| node_index.get(id)),
        ) else {
            // Myro connectors always join two shapes, so loose lines are left behind.
            continue;
        };

        let arrow_at = |key: &str, default: bool| cell.style.get(key).map_or(default, |v| !v.is_empty() && v != "none");
        let (start, end) = (arrow_at("startArrow", false), arrow_at("endArrow", true));
        let (from, to, arrow) = match (start, end) {
            (true, true) => (source, target, Arrow::Both),
            (false, true) => (source, target, Arrow::End),
            (true, false) => (target, source, Arrow::End),
            (false, false) => (source, target, Arrow::None),
        };
        let edge_style = cell.style.get("edgeStyle").map(String::as_str).unwrap_or_default();
        let label = if cell.value.is_empty() {
            edge_labels.get(cell.id.as_str()).cloned().unwrap_or_default()
        } else {
            cell.value.clone()
        };

        diagram.edges.push(Edge {
            from,
            to,
            label,
            stroke: cell.style.get("strokeColor").cloned(),
            dashed: cell.style.get("dashed").is_some_and(|v| v == "1"),
            arrow,
            straight: !["orthogonal", "elbow", "entityRelation", "isometric"]
                .iter()
                .any(|style| edge_style.contains(style)),
        });
    }

    diagram
}

/// Which Myro shape best matches a draw.io style, or `None` for invisible groups.
fn kind(style: &HashMap<String, String>) -> Option<Kind> {
    let has = |name: &str| style.contains_key(name) || style.get("shape").is_some_and(|shape| shape == name);
    let shape = style.get("shape").map(String::as_str).unwrap_or_default();

    let kind = if has("group") {
        return None;
    } else if has("swimlane") || has("container") && style.get("container").is_some_and(|v| v == "1") {
        Kind::Frame
    } else if has("text") || has("edgeLabel") {
        Kind::Text
    } else if has("ellipse") || has("doubleEllipse") || shape.ends_with(".start_2") {
        Kind::Ellipse
    } else if has("rhombus") || shape.ends_with(".decision") {
        Kind::Diamond
    } else if shape.starts_with("cylinder") || has("datastore") || shape.ends_with(".database") {
        Kind::Cylinder
    } else if has("cloud") {
        Kind::Cloud
    } else if has("hexagon") {
        Kind::Hexagon
    } else if has("umlActor") {
        Kind::Person
    } else if has("note") || shape == "note2" {
        Kind::Sticky
    } else if style.get("rounded").is_some_and(|v| v == "1") {
        Kind::Rounded
    } else {
        Kind::Rect
    };

    Some(kind)
}

/// Shapes inside a group or swimlane store positions relative to it, so add up their ancestors' positions.
fn offset(cell: &Cell, by_id: &HashMap<&str, &Cell>) -> (f64, f64) {
    let (mut dx, mut dy) = (0.0, 0.0);
    let mut parent = cell.parent.as_deref();

    // The depth cap stops a file whose cells are each other's parents from looping forever.
    for _ in 0..64 {
        let Some(ancestor) = parent.and_then(|id| by_id.get(id)).filter(|c| c.vertex) else {
            break;
        };
        dx += ancestor.x;
        dy += ancestor.y;
        parent = ancestor.parent.as_deref();
    }

    (dx, dy)
}

/// Labels saved with `html=1` hold markup; keep their line breaks and drop the tags.
fn html_to_text(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut rest = html;

    while let Some(start) = rest.find('<') {
        text.push_str(&rest[..start]);
        let Some(end) = rest[start..].find('>') else {
            rest = "";
            break;
        };
        let tag = rest[start + 1..start + end]
            .trim_start_matches('/')
            .to_ascii_lowercase();
        let name = tag
            .split(|c: char| c.is_whitespace() || c == '/')
            .next()
            .unwrap_or_default();

        if matches!(name, "br" | "div" | "p" | "li") && !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        rest = &rest[start + end + 1..];
    }
    text.push_str(rest);

    decode_entities(&text)
        .lines()
        .map(str::trim)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

fn decode_entities(text: &str) -> String {
    let mut decoded = String::with_capacity(text.len());
    let mut rest = text;

    while let Some(start) = rest.find('&') {
        decoded.push_str(&rest[..start]);
        rest = &rest[start..];

        let entity = rest[1..].find(';').filter(|&end| end <= 10).map(|end| &rest[1..=end]);
        let character = entity.and_then(|name| match name {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" | "#39" => Some('\''),
            "nbsp" => Some(' '),
            _ => name
                .strip_prefix("#x")
                .or_else(|| name.strip_prefix("#X"))
                .map(|hex| u32::from_str_radix(hex, 16))
                .or_else(|| name.strip_prefix('#').map(str::parse::<u32>))
                .and_then(Result::ok)
                .and_then(char::from_u32),
        });

        match (entity, character) {
            (Some(name), Some(character)) => {
                decoded.push(character);
                rest = &rest[name.len() + 2..];
            }
            _ => {
                decoded.push('&');
                rest = &rest[1..];
            }
        }
    }
    decoded.push_str(rest);

    decoded
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turns_html_labels_into_plain_text() {
        assert_eq!(html_to_text("Order<br>Service"), "Order\nService");
        assert_eq!(
            html_to_text("<div><b>API</b></div><div>v2 &amp; v3&nbsp;</div>"),
            "API\nv2 & v3"
        );
        assert_eq!(html_to_text("a &lt; b &#8594; c"), "a < b → c");
        assert_eq!(html_to_text("R&D"), "R&D");
    }

    #[test]
    fn reads_shape_kinds_from_styles() {
        let kind_of = |s: &str| kind(&style(s));

        assert_eq!(kind_of("rounded=1;whiteSpace=wrap;html=1;"), Some(Kind::Rounded));
        assert_eq!(kind_of("ellipse;whiteSpace=wrap;html=1;"), Some(Kind::Ellipse));
        assert_eq!(kind_of("rhombus;whiteSpace=wrap;html=1;"), Some(Kind::Diamond));
        assert_eq!(
            kind_of("shape=cylinder3;whiteSpace=wrap;boundedLbl=1;"),
            Some(Kind::Cylinder)
        );
        assert_eq!(
            kind_of("shape=umlActor;verticalLabelPosition=bottom;"),
            Some(Kind::Person)
        );
        assert_eq!(kind_of("swimlane;startSize=23;"), Some(Kind::Frame));
        assert_eq!(kind_of("text;html=1;"), Some(Kind::Text));
        assert_eq!(kind_of("group"), None);
        assert_eq!(kind_of(""), Some(Kind::Rect));
    }
}
