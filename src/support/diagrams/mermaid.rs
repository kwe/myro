//! Reads Mermaid flowcharts (`flowchart` or `graph`) and lays them out, since Mermaid stores no positions.

use std::collections::HashMap;

use super::layout::{self, Direction};
use super::{Arrow, Diagram, Edge, Kind, MAX_ELEMENTS, Node, text_width, too_big};

const FONT_SIZE: f64 = 15.0;
const FRAME_PADDING: f64 = 30.0;
/// Subgraphs aren't elements until they become frames, so they get a limit of their own.
const MAX_SUBGRAPHS: usize = 200;

/// Left, top, right and bottom edges.
type Area = (f64, f64, f64, f64);

pub fn parse(source: &str) -> Result<Diagram, String> {
    let mut lines = statements(source);
    let header = lines.next().unwrap_or_default();
    let mut words = header.split_whitespace();

    if !matches!(words.next(), Some("flowchart" | "graph")) {
        return Err("Myro can import Mermaid flowcharts (starting with \"flowchart\" or \"graph\").".into());
    }

    let direction = match words.next().unwrap_or("TB").to_ascii_uppercase().as_str() {
        "LR" => Direction::Right,
        "RL" => Direction::Left,
        "BT" => Direction::Up,
        _ => Direction::Down,
    };

    let lines: Vec<String> = lines.collect();
    let mut chart = Chart::default();

    // Classes may be defined after the nodes that use them.
    for line in lines.iter().filter(|line| line.starts_with("classDef ")) {
        chart.statement(line);
    }

    for line in lines.iter().filter(|line| !line.starts_with("classDef ")) {
        chart.statement(line);

        // Checked as we go, since `a & b & … --> c & d & …` multiplies into many links from a short line.
        if chart.too_big
            || chart.nodes.len() + chart.edges.len() > MAX_ELEMENTS
            || chart.subgraphs.len() > MAX_SUBGRAPHS
        {
            return Err(too_big());
        }
    }

    Ok(chart.into_diagram(direction))
}

/// Statements, one per line or separated by semicolons, without comments or front matter.
fn statements(source: &str) -> impl Iterator<Item = String> + '_ {
    let mut lines = source.lines().peekable();

    if lines.peek().is_some_and(|line| line.trim() == "---") {
        lines.next();
        for line in lines.by_ref() {
            if line.trim() == "---" {
                break;
            }
        }
    }

    lines
        .map(|line| line.split("%%").next().unwrap_or_default())
        .flat_map(split_semicolons)
        .map(|statement| statement.trim().to_string())
        .filter(|statement| !statement.is_empty())
}

fn split_semicolons(line: &str) -> Vec<&str> {
    split_top_level(line, ';')
}

/// Splits on a separator, skipping any inside quotes or brackets, so labels like `[Tom #amp; Jerry]` stay whole.
fn split_top_level(text: &str, separator: char) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut start = 0;

    while let Some(at) = find_top_level(&text[start..], separator) {
        parts.push(&text[start..start + at]);
        start += at + separator.len_utf8();
    }
    parts.push(&text[start..]);

    parts
}

/// The first `target` outside quotes and brackets.
fn find_top_level(text: &str, target: char) -> Option<usize> {
    let mut quoted = false;
    let mut depth = 0usize;

    for (i, c) in text.char_indices() {
        if c == '"' {
            quoted = !quoted;
        } else if quoted {
            continue;
        } else if c == target && depth == 0 {
            return Some(i);
        } else if matches!(c, '[' | '(' | '{') {
            depth += 1;
        } else if matches!(c, ']' | ')' | '}') {
            depth = depth.saturating_sub(1);
        }
    }

    None
}

#[derive(Default)]
struct MermaidNode {
    id: String,
    kind: Kind,
    label: Option<String>,
    fill: Option<String>,
    stroke: Option<String>,
    subgraph: Option<usize>,
}

struct Subgraph {
    id: String,
    title: String,
    parent: Option<usize>,
}

#[derive(Clone)]
struct Link {
    label: String,
    dashed: bool,
    arrow: Arrow,
    visible: bool,
}

#[derive(Default)]
struct Chart {
    nodes: Vec<MermaidNode>,
    index: HashMap<String, usize>,
    edges: Vec<(usize, usize, Link)>,
    subgraphs: Vec<Subgraph>,
    open: Vec<usize>,
    classes: HashMap<String, (Option<String>, Option<String>)>,
    too_big: bool,
}

impl Chart {
    fn statement(&mut self, line: &str) {
        let (keyword, rest) = line.split_once(char::is_whitespace).unwrap_or((line, ""));
        let rest = rest.trim();

        match keyword {
            "subgraph" => self.open_subgraph(rest),
            "end" => {
                self.open.pop();
            }
            "style" => {
                if let Some((id, css)) = rest.split_once(char::is_whitespace) {
                    let (fill, stroke) = colors(css);
                    let node = self.node(id);
                    let node = &mut self.nodes[node];
                    node.fill = fill.or(node.fill.take());
                    node.stroke = stroke.or(node.stroke.take());
                }
            }
            "classDef" => {
                if let Some((names, css)) = rest.split_once(char::is_whitespace) {
                    for name in names.split(',') {
                        self.classes.insert(name.trim().to_string(), colors(css));
                    }
                }
            }
            "class" => {
                if let Some((ids, class)) = rest.rsplit_once(char::is_whitespace) {
                    for id in ids.split(',') {
                        self.apply_class(id.trim(), class.trim());
                    }
                }
            }
            "direction" | "linkStyle" | "click" | "accTitle" | "accDescr" | "title" => {}
            _ => self.chain(line),
        }
    }

    fn open_subgraph(&mut self, rest: &str) {
        let (id, title) = match rest.find('[') {
            Some(start) => {
                let id = rest[..start].trim();
                let title = rest[start + 1..].trim_end().trim_end_matches(']');
                (id.to_string(), unquote(title))
            }
            None => {
                let title = unquote(rest);
                let id = if rest.contains(char::is_whitespace) || rest.starts_with('"') {
                    title.clone()
                } else {
                    rest.to_string()
                };
                (id, title)
            }
        };

        self.subgraphs.push(Subgraph {
            id,
            title,
            parent: self.open.last().copied(),
        });
        self.open.push(self.subgraphs.len() - 1);
    }

    fn apply_class(&mut self, id: &str, class: &str) {
        let Some((fill, stroke)) = self.classes.get(class).cloned() else {
            return;
        };
        let node = self.node(id);
        let node = &mut self.nodes[node];
        node.fill = fill.or(node.fill.take());
        node.stroke = stroke.or(node.stroke.take());
    }

    /// The index of the node with this ID, adding it to the open subgraph the first time it's seen.
    fn node(&mut self, id: &str) -> usize {
        if let Some(&index) = self.index.get(id) {
            return index;
        }

        self.nodes.push(MermaidNode {
            id: id.to_string(),
            subgraph: self.open.last().copied(),
            ..Default::default()
        });
        self.index.insert(id.to_string(), self.nodes.len() - 1);

        self.nodes.len() - 1
    }

    /// A statement like `A[Start] --> B{Ok?} -->|yes| C & D`.
    fn chain(&mut self, line: &str) {
        let mut cursor = Cursor { rest: line };
        let Some(mut previous) = self.group(&mut cursor) else {
            return;
        };

        while let Some(link) = cursor.link() {
            let Some(next) = self.group(&mut cursor) else {
                return;
            };

            if self.nodes.len() + self.edges.len() + previous.len() * next.len() > MAX_ELEMENTS {
                self.too_big = true;
                return;
            }

            for &from in &previous {
                for &to in &next {
                    self.edges.push((from, to, link.clone()));
                }
            }
            previous = next;
        }
    }

    /// One or more nodes joined with `&`.
    fn group(&mut self, cursor: &mut Cursor) -> Option<Vec<usize>> {
        let mut group = vec![self.reference(cursor)?];

        while cursor.eat("&") {
            group.push(self.reference(cursor)?);
        }

        Some(group)
    }

    fn reference(&mut self, cursor: &mut Cursor) -> Option<usize> {
        let id = cursor.id()?;
        let index = self.node(&id);

        if let Some((kind, label)) = cursor.shape() {
            let node = &mut self.nodes[index];
            node.kind = kind;
            node.label = label.or(node.label.take());
        }

        if cursor.eat(":::")
            && let Some(class) = cursor.id()
        {
            self.apply_class(&id, &class);
        }

        Some(index)
    }

    fn into_diagram(self, direction: Direction) -> Diagram {
        let subgraph_ids: HashMap<&str, usize> = self
            .subgraphs
            .iter()
            .enumerate()
            .map(|(i, s)| (s.id.as_str(), i))
            .collect();

        // Links can point at a whole subgraph; those become links to its frame instead of a stray node.
        let keep: Vec<usize> = (0..self.nodes.len())
            .filter(|&i| !subgraph_ids.contains_key(self.nodes[i].id.as_str()))
            .collect();
        let position_of: HashMap<usize, usize> = keep.iter().enumerate().map(|(new, &old)| (old, new)).collect();

        let mut diagram = Diagram::default();
        for &i in &keep {
            let node = &self.nodes[i];
            let text = node.label.clone().unwrap_or_else(|| node.id.clone());
            let (w, h) = size(node.kind, &text);

            diagram.nodes.push(Node {
                kind: node.kind,
                x: 0.0,
                y: 0.0,
                w,
                h,
                text,
                fill: node.fill.clone(),
                stroke: node.stroke.clone(),
                font_size: Some(FONT_SIZE),
            });
        }

        // For ranking, a link to a subgraph counts as a link to its first shape.
        let inside = |node: usize, subgraph: usize| {
            let mut current = self.nodes[node].subgraph;
            while let Some(s) = current {
                if s == subgraph {
                    return true;
                }
                current = self.subgraphs[s].parent;
            }
            false
        };
        let ranked = |old: usize| {
            position_of.get(&old).copied().or_else(|| {
                let subgraph = *subgraph_ids.get(self.nodes[old].id.as_str())?;
                keep.iter().position(|&i| inside(i, subgraph))
            })
        };
        let sizes: Vec<(f64, f64)> = diagram.nodes.iter().map(|n| (n.w, n.h)).collect();
        let lane_edges: Vec<(usize, usize)> = self
            .edges
            .iter()
            .filter_map(|(from, to, _)| Some((ranked(*from)?, ranked(*to)?)))
            .collect();
        let groups: Vec<Option<usize>> = keep.iter().map(|&i| self.nodes[i].subgraph).collect();

        for (node, (x, y)) in diagram
            .nodes
            .iter_mut()
            .zip(layout::layered(&sizes, &lane_edges, &groups, direction))
        {
            node.x = x;
            node.y = y;
        }

        let frames = self.frames(&keep, &diagram.nodes);
        let frame_offset = diagram.nodes.len();
        let frame_index: HashMap<usize, usize> = frames
            .iter()
            .enumerate()
            .map(|(i, (subgraph, _))| (*subgraph, frame_offset + i))
            .collect();
        diagram.nodes.extend(frames.into_iter().map(|(_, frame)| frame));

        let target = |old: usize| {
            position_of.get(&old).copied().or_else(|| {
                subgraph_ids
                    .get(self.nodes[old].id.as_str())
                    .and_then(|subgraph| frame_index.get(subgraph).copied())
            })
        };

        for (from, to, link) in self.edges.iter().filter(|(_, _, link)| link.visible) {
            let (Some(from), Some(to)) = (target(*from), target(*to)) else {
                continue;
            };

            diagram.edges.push(Edge {
                from,
                to,
                label: link.label.clone(),
                stroke: None,
                dashed: link.dashed,
                arrow: link.arrow,
                straight: false,
            });
        }

        diagram
    }

    /// A frame around each subgraph's shapes, working outwards so parents enclose their children.
    fn frames(&self, keep: &[usize], nodes: &[Node]) -> Vec<(usize, Node)> {
        let mut boxes: Vec<Option<Area>> = vec![None; self.subgraphs.len()];
        let grow = |boxes: &mut Vec<Option<Area>>, subgraph: usize, area: Area| {
            let current = boxes[subgraph].get_or_insert(area);
            *current = (
                current.0.min(area.0),
                current.1.min(area.1),
                current.2.max(area.2),
                current.3.max(area.3),
            );
        };

        for (position, &i) in keep.iter().enumerate() {
            if let Some(subgraph) = self.nodes[i].subgraph {
                let n = &nodes[position];
                grow(&mut boxes, subgraph, (n.x, n.y, n.x + n.w, n.y + n.h));
            }
        }

        // Children always come after their parents, so walking backwards finishes each child first.
        for subgraph in (0..self.subgraphs.len()).rev() {
            if let (Some(parent), Some(area)) = (self.subgraphs[subgraph].parent, boxes[subgraph]) {
                let padded = (
                    area.0 - FRAME_PADDING,
                    area.1 - FRAME_PADDING - 20.0,
                    area.2 + FRAME_PADDING,
                    area.3 + FRAME_PADDING,
                );
                grow(&mut boxes, parent, padded);
            }
        }

        boxes
            .into_iter()
            .enumerate()
            .filter_map(|(subgraph, area)| {
                let (left, top, right, bottom) = area?;
                Some((
                    subgraph,
                    Node {
                        kind: Kind::Frame,
                        x: left - FRAME_PADDING,
                        y: top - FRAME_PADDING,
                        w: right - left + FRAME_PADDING * 2.0,
                        h: bottom - top + FRAME_PADDING * 2.0,
                        text: self.subgraphs[subgraph].title.clone(),
                        fill: None,
                        stroke: None,
                        font_size: Some(14.0),
                    },
                ))
            })
            .collect()
    }
}

fn size(kind: Kind, text: &str) -> (f64, f64) {
    let lines = text.lines().count().max(1) as f64;
    let width = text_width(text, FONT_SIZE) + 40.0;
    let height = lines * FONT_SIZE * 1.4 + 36.0;

    match kind {
        Kind::Diamond => ((width * 1.4).clamp(140.0, 360.0), (height * 1.6).max(110.0)),
        Kind::Ellipse => (width.clamp(110.0, 320.0), height.max(80.0)),
        Kind::Hexagon => ((width + 30.0).clamp(150.0, 340.0), height.max(80.0)),
        Kind::Cylinder => (width.clamp(120.0, 300.0), (height + 30.0).max(100.0)),
        _ => (width.clamp(140.0, 320.0), height.max(64.0)),
    }
}

/// Fill and stroke from Mermaid's `fill:#f9f,stroke:#333,stroke-width:2px`.
fn colors(css: &str) -> (Option<String>, Option<String>) {
    let mut fill = None;
    let mut stroke = None;

    for declaration in css.split(',') {
        match declaration.split_once(':') {
            Some((name, value)) if name.trim() == "fill" => fill = Some(value.trim().to_string()),
            Some((name, value)) if name.trim() == "stroke" => stroke = Some(value.trim().to_string()),
            _ => {}
        }
    }

    (fill, stroke)
}

fn unquote(text: &str) -> String {
    let text = text.trim();
    let text = text.strip_prefix('"').and_then(|t| t.strip_suffix('"')).unwrap_or(text);
    let text = text.strip_prefix('`').and_then(|t| t.strip_suffix('`')).unwrap_or(text);

    text.replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("\\n", "\n")
        .replace("#quot;", "\"")
        .replace("#amp;", "&")
        .trim()
        .to_string()
}

struct Cursor<'a> {
    rest: &'a str,
}

/// Openers and closers for node shapes, longest first so `((` wins over `(`.
const SHAPES: &[(&str, &str, Kind)] = &[
    ("(((", ")))", Kind::Ellipse),
    ("((", "))", Kind::Ellipse),
    ("([", "])", Kind::Rounded),
    ("[(", ")]", Kind::Cylinder),
    ("[[", "]]", Kind::Rect),
    ("[/", "/]", Kind::Rect),
    ("[/", "\\]", Kind::Rect),
    ("[\\", "\\]", Kind::Rect),
    ("[\\", "/]", Kind::Rect),
    ("{{", "}}", Kind::Hexagon),
    ("{", "}", Kind::Diamond),
    ("(", ")", Kind::Rounded),
    ("[", "]", Kind::Rect),
    (">", "]", Kind::Rect),
];

impl Cursor<'_> {
    fn skip_space(&mut self) {
        self.rest = self.rest.trim_start();
    }

    fn eat(&mut self, token: &str) -> bool {
        self.skip_space();
        match self.rest.strip_prefix(token) {
            Some(rest) => {
                self.rest = rest;
                true
            }
            None => false,
        }
    }

    fn id(&mut self) -> Option<String> {
        self.skip_space();
        let mut chars = self.rest.char_indices().peekable();
        let mut end = 0;

        while let Some((i, c)) = chars.next() {
            let next = chars.peek().map(|&(_, c)| c);
            let part_of_id = c.is_alphanumeric()
                || c == '_'
                || (c == '-' || c == '.') && i > 0 && next.is_some_and(|next| next.is_alphanumeric() || next == '_');

            if !part_of_id {
                break;
            }
            end = i + c.len_utf8();
        }

        if end == 0 {
            return None;
        }

        let id = self.rest[..end].to_string();
        self.rest = &self.rest[end..];

        Some(id)
    }

    /// The shape and label that may follow a node ID, like `[Label]` or `@{ shape: cyl, label: "DB" }`.
    fn shape(&mut self) -> Option<(Kind, Option<String>)> {
        if let Some(body) = self.rest.strip_prefix("@{") {
            let end = find_top_level(body, '}')?;
            let (kind, label) = expanded_shape(&body[..end]);
            self.rest = &body[end + 1..];
            return Some((kind, label));
        }

        let (open, close, kind) = SHAPES.iter().find(|(open, close, _)| {
            self.rest
                .strip_prefix(open)
                .is_some_and(|body| closing(body, close).is_some())
        })?;
        let body = &self.rest[open.len()..];
        let end = closing(body, close)?;
        self.rest = &body[end + close.len()..];

        Some((*kind, Some(unquote(&body[..end]))))
    }

    /// A link between nodes, with its label, like `-->`, `-.->`, `==>`, `-- text -->` or `---|text|`.
    fn link(&mut self) -> Option<Link> {
        self.skip_space();
        let start = self.rest;
        let both = self.rest.starts_with('<');
        let body = if both { &self.rest[1..] } else { self.rest };
        let run = body.len() - body.trim_start_matches(['-', '=', '.', '~']).len();
        let stroke = &body[..run];

        if run < 2 || !(stroke.starts_with('-') || stroke.starts_with('=') || stroke.starts_with('~')) {
            self.rest = start;
            return None;
        }

        let mut rest = &body[run..];
        let mut label = String::new();
        let mut dashed = stroke.contains('.');
        let mut arrow_end = false;

        if let Some(after) = rest.strip_prefix('>') {
            arrow_end = true;
            rest = after;
        } else if matches!(stroke, "--" | "-." | "==") && rest.starts_with(char::is_whitespace) {
            // `-- text -->`: the label sits inside the link, up to the closing half.
            let (at, closer) = ["-->", "---", ".->", ".-", "==>", "==="]
                .iter()
                .filter_map(|closer| rest.find(closer).map(|at| (at, *closer)))
                .min_by_key(|(at, _)| *at)?;
            label = unquote(&rest[..at]);
            dashed |= closer.starts_with('.');
            arrow_end = closer.ends_with('>');
            rest = &rest[at + closer.len()..];
        } else if let Some(after) = rest
            .strip_prefix(['x', 'o'])
            .filter(|after| after.starts_with(char::is_whitespace))
        {
            arrow_end = true;
            rest = after;
        }

        self.rest = rest;
        if self.eat("|") {
            let end = self.rest.find('|')?;
            label = unquote(&self.rest[..end]);
            self.rest = &self.rest[end + 1..];
        }

        Some(Link {
            label,
            dashed,
            arrow: match (both, arrow_end) {
                (true, true) => Arrow::Both,
                (false, true) => Arrow::End,
                _ => Arrow::None,
            },
            visible: !stroke.starts_with('~'),
        })
    }
}

/// Where a shape's label ends, skipping over a quoted label so brackets inside quotes don't count.
fn closing(body: &str, close: &str) -> Option<usize> {
    let trimmed = body.trim_start();
    if let Some(quoted) = trimmed.strip_prefix('"') {
        let quote_end = quoted.find('"')?;
        let offset = body.len() - trimmed.len() + 1 + quote_end + 1;
        return body[offset..].find(close).map(|at| offset + at);
    }

    body.find(close)
}

/// Mermaid's newer `A@{ shape: cyl, label: "Orders" }` syntax.
fn expanded_shape(body: &str) -> (Kind, Option<String>) {
    let mut kind = Kind::Rect;
    let mut label = None;

    for field in split_top_level(body, ',') {
        let Some((name, value)) = field.split_once(':') else {
            continue;
        };
        let value = unquote(value);
        match name.trim() {
            "shape" => {
                kind = match value.as_str() {
                    "rounded" | "stadium" | "pill" | "event" | "terminal" => Kind::Rounded,
                    "circle" | "circ" | "dbl-circ" | "double-circle" | "sm-circ" | "small-circle" => Kind::Ellipse,
                    "diam" | "diamond" | "decision" | "question" => Kind::Diamond,
                    "hex" | "hexagon" | "prepare" => Kind::Hexagon,
                    "cyl" | "cylinder" | "database" | "db" | "h-cyl" | "das" => Kind::Cylinder,
                    "cloud" => Kind::Cloud,
                    "text" => Kind::Text,
                    "doc" | "document" | "notch-rect" | "card" => Kind::Sticky,
                    _ => Kind::Rect,
                }
            }
            "label" => label = Some(value),
            _ => {}
        }
    }

    (kind, label)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chart(source: &str) -> Diagram {
        parse(source).expect("flowchart parses")
    }

    fn texts(diagram: &Diagram) -> Vec<&str> {
        diagram.nodes.iter().map(|n| n.text.as_str()).collect()
    }

    #[test]
    fn reads_node_shapes_and_labels() {
        let diagram = chart(
            "flowchart TD\n  a[Box] --> b(Rounded) --> c((Circle))\n  c --> d{Decide?} --> e{{Hex}}\n  e --> f[(Orders DB)] --> g([Stadium])\n  g --> h[\"Quoted [brackets]\"]",
        );

        let kinds: Vec<Kind> = diagram.nodes.iter().map(|n| n.kind).collect();
        assert_eq!(
            kinds,
            [
                Kind::Rect,
                Kind::Rounded,
                Kind::Ellipse,
                Kind::Diamond,
                Kind::Hexagon,
                Kind::Cylinder,
                Kind::Rounded,
                Kind::Rect
            ]
        );
        assert_eq!(texts(&diagram)[7], "Quoted [brackets]");
        assert_eq!(diagram.edges.len(), 7);
    }

    #[test]
    fn reads_link_styles_and_labels() {
        let diagram = chart(
            "graph LR\nA -->|yes| B\nB -. maybe .-> C\nC <--> D\nD --- E\nE == heavy ==> F\nF ~~~ G\nG -- plain --- H",
        );
        let edges: Vec<(&str, bool, Arrow)> = diagram
            .edges
            .iter()
            .map(|e| (e.label.as_str(), e.dashed, e.arrow))
            .collect();

        assert_eq!(
            edges,
            [
                ("yes", false, Arrow::End),
                ("maybe", true, Arrow::End),
                ("", false, Arrow::Both),
                ("", false, Arrow::None),
                ("heavy", false, Arrow::End),
                ("plain", false, Arrow::None),
            ]
        );
    }

    #[test]
    fn expands_ampersands_and_hyphenated_ids() {
        let diagram = chart("flowchart TD\n  web-app & mobile-app --> api-gateway;api-gateway-->db");

        assert_eq!(texts(&diagram), ["web-app", "mobile-app", "api-gateway", "db"]);
        assert_eq!(diagram.edges.len(), 3);
    }

    #[test]
    fn frames_subgraphs_around_their_nodes() {
        let diagram = chart(
            "flowchart LR\n  subgraph cloud [AWS]\n    api[API] --> db[(DB)]\n  end\n  subgraph Client side\n    web[Web]\n  end\n  web --> api\n  web --> cloud",
        );
        let frame = diagram.nodes.iter().find(|n| n.text == "AWS").expect("AWS frame");
        let api = diagram.nodes.iter().find(|n| n.text == "API").unwrap();
        let web = diagram.nodes.iter().find(|n| n.text == "Web").unwrap();

        assert_eq!(frame.kind, Kind::Frame);
        assert!(frame.x < api.x && frame.x + frame.w > api.x + api.w);
        assert!(
            web.x + web.w < frame.x || web.x > frame.x + frame.w,
            "web sits outside the AWS frame"
        );
        assert!(
            diagram
                .nodes
                .iter()
                .any(|n| n.kind == Kind::Frame && n.text == "Client side")
        );
        assert!(
            !texts(&diagram).contains(&"cloud"),
            "links to a subgraph point at its frame"
        );
        assert_eq!(diagram.edges.len(), 3);
    }

    #[test]
    fn applies_styles_and_classes() {
        let diagram = chart(
            "flowchart TD\n  classDef hot fill:#fee2e2,stroke:#dc2626\n  a[Alert]:::hot --> b[Ok]\n  style b fill:#dcfce7\n  %% comment --> ignored",
        );

        assert_eq!(diagram.nodes[0].fill.as_deref(), Some("#fee2e2"));
        assert_eq!(diagram.nodes[0].stroke.as_deref(), Some("#dc2626"));
        assert_eq!(diagram.nodes[1].fill.as_deref(), Some("#dcfce7"));
        assert_eq!(diagram.nodes.len(), 2);
    }

    #[test]
    fn handles_forward_classes_and_tricky_labels() {
        let diagram = chart(
            "flowchart TD\n  a[Alert]:::hot --> b[Tom #amp; Jerry]\n  db@{ shape: cyl }\n  c@{ shape: rect, label: \"Orders, returns } more\" }\n  classDef hot fill:#fee2e2",
        );

        assert_eq!(diagram.nodes[0].fill.as_deref(), Some("#fee2e2"));
        assert_eq!(
            texts(&diagram),
            ["Alert", "Tom & Jerry", "db", "Orders, returns } more"]
        );
        assert_eq!(diagram.nodes[2].kind, Kind::Cylinder);
        assert_eq!(diagram.edges.len(), 1);
    }

    #[test]
    fn ranks_links_to_subgraphs() {
        let diagram = chart("flowchart LR\n  subgraph s\n    a[A]\n  end\n  s --> b[B]");
        let (a, b) = (&diagram.nodes[0], &diagram.nodes[1]);

        assert!(b.x > a.x + a.w, "B sits downstream of the subgraph");
    }

    #[test]
    fn rejects_huge_link_fans_without_building_them() {
        let side = vec!["a"; 10_000].join(" & ");
        let source = format!("flowchart TD\n{side} --> {}", side.replace('a', "b"));

        assert!(parse(&source).is_err());
    }

    #[test]
    fn rejects_other_mermaid_diagrams() {
        assert!(parse("sequenceDiagram\n  Alice->>Bob: Hi").is_err());
        assert!(parse("pie title Pets").is_err());
    }
}
