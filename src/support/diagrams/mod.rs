//! Turns diagrams drawn in other tools into board elements.

mod drawio;
mod layout;
mod mermaid;

use std::collections::HashMap;

use serde_json::{Value, json};

use crate::support::elements;

/// The largest diagram we import, matching how many elements one board change may carry.
pub const MAX_ELEMENTS: usize = 2_000;
const MAX_TEXT: usize = 5_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Kind {
    #[default]
    Rect,
    Rounded,
    Ellipse,
    Diamond,
    Cylinder,
    Cloud,
    Hexagon,
    Person,
    Text,
    Sticky,
    Frame,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Kind::Rect => "rect",
            Kind::Rounded => "rounded",
            Kind::Ellipse => "ellipse",
            Kind::Diamond => "diamond",
            Kind::Cylinder => "cylinder",
            Kind::Cloud => "cloud",
            Kind::Hexagon => "hexagon",
            Kind::Person => "person",
            Kind::Text => "text",
            Kind::Sticky => "sticky",
            Kind::Frame => "frame",
        }
    }

    fn default_fill(self) -> &'static str {
        match self {
            Kind::Sticky => "#fef08a",
            Kind::Text | Kind::Frame => "transparent",
            _ => "#ffffff",
        }
    }

    fn default_stroke(self) -> &'static str {
        match self {
            Kind::Frame => "#9ca3af",
            _ => "#1f2937",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Node {
    pub kind: Kind,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub text: String,
    pub fill: Option<String>,
    pub stroke: Option<String>,
    pub font_size: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Arrow {
    End,
    Both,
    None,
}

#[derive(Debug, Clone)]
pub struct Edge {
    /// Indexes into the diagram's nodes.
    pub from: usize,
    pub to: usize,
    pub label: String,
    pub stroke: Option<String>,
    pub dashed: bool,
    pub arrow: Arrow,
    /// Drawn as a plain straight line in the source; everything else gets Myro's smart routing.
    pub straight: bool,
}

#[derive(Debug, Default)]
pub struct Diagram {
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
}

/// Reads a draw.io file or a Mermaid flowchart into board elements keyed by ID.
pub fn import(source: &str) -> Result<Value, String> {
    let source = source.trim_start_matches('\u{feff}').trim();

    if source.is_empty() {
        return Err("Paste a diagram or choose a file to import.".into());
    }

    let diagram = if source.starts_with('<') {
        drawio::parse(source)?
    } else {
        mermaid::parse(source)?
    };

    if diagram.nodes.is_empty() {
        return Err("We couldn't find any shapes in that diagram.".into());
    }

    if diagram.nodes.len() + diagram.edges.len() > MAX_ELEMENTS {
        return Err(too_big());
    }

    // Everything we build should already be valid; checking again keeps a parser bug off the canvas.
    elements::validated(diagram.into_elements()).map_err(|_| "That diagram has shapes Myro can't draw.".to_string())
}

impl Diagram {
    fn into_elements(self) -> HashMap<String, Value> {
        let mut elements = HashMap::with_capacity(self.nodes.len() + self.edges.len());

        // Frames go underneath, then shapes in source order, then connectors on top.
        let mut order: Vec<usize> = (0..self.nodes.len()).collect();
        order.sort_by_key(|&i| self.nodes[i].kind != Kind::Frame);

        for (z, &i) in order.iter().enumerate() {
            let node = &self.nodes[i];
            let id = format!("n{i}");
            let kind = node.kind;

            elements.insert(
                id.clone(),
                json!({
                    "id": id,
                    "type": "shape",
                    "kind": kind.name(),
                    "x": round(node.x),
                    "y": round(node.y),
                    "w": round(node.w.clamp(10.0, 20_000.0)),
                    "h": round(node.h.clamp(10.0, 20_000.0)),
                    "text": truncate(&node.text),
                    "fill": color(node.fill.as_deref()).unwrap_or(kind.default_fill()),
                    "stroke": color(node.stroke.as_deref()).unwrap_or(kind.default_stroke()),
                    "fontSize": node.font_size.unwrap_or(14.0).clamp(6.0, 200.0).round(),
                    "z": z,
                }),
            );
        }

        // The editor can't draw a line from a shape to itself, so loops would be invisible.
        for (i, edge) in self.edges.iter().enumerate().filter(|(_, edge)| edge.from != edge.to) {
            let id = format!("e{i}");

            elements.insert(
                id.clone(),
                json!({
                    "id": id,
                    "type": "connector",
                    "from": format!("n{}", edge.from),
                    "to": format!("n{}", edge.to),
                    "label": truncate(&edge.label),
                    "stroke": color(edge.stroke.as_deref()).unwrap_or("#4b5563"),
                    "dashed": edge.dashed,
                    "arrow": match edge.arrow {
                        Arrow::End => "end",
                        Arrow::Both => "both",
                        Arrow::None => "none",
                    },
                    "routing": if edge.straight { "straight" } else { "smart" },
                    "z": self.nodes.len() + i,
                }),
            );
        }

        elements
    }
}

pub fn too_big() -> String {
    format!("That diagram is too big. Myro imports up to {MAX_ELEMENTS} shapes and connectors.")
}

fn round(value: f64) -> f64 {
    if value.is_finite() { value.round() } else { 0.0 }
}

fn truncate(text: &str) -> String {
    text.chars().take(MAX_TEXT).collect()
}

/// Keeps only colours the canvas can draw: hex codes and "none" for no fill.
fn color(value: Option<&str>) -> Option<&str> {
    let value = value?.trim();

    if value.eq_ignore_ascii_case("none") || value.eq_ignore_ascii_case("transparent") {
        return Some("transparent");
    }

    let hex = value.strip_prefix('#')?;
    let valid = matches!(hex.len(), 3 | 4 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit());

    valid.then_some(value)
}

/// A rough width for a label, so imported shapes are big enough to read without resizing.
fn text_width(text: &str, font_size: f64) -> f64 {
    let longest = text.lines().map(|line| line.chars().count()).max().unwrap_or(0);

    longest as f64 * font_size * 0.6
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_colours_the_canvas_can_draw() {
        assert_eq!(color(Some("#fff")), Some("#fff"));
        assert_eq!(color(Some("#DAE8FC")), Some("#DAE8FC"));
        assert_eq!(color(Some("none")), Some("transparent"));
        assert_eq!(color(Some("default")), None);
        assert_eq!(color(Some("#xyz")), None);
        assert_eq!(color(Some("url(javascript:alert(1))")), None);
    }

    #[test]
    fn rejects_empty_and_unknown_sources() {
        assert!(import("  ").is_err());
        assert!(import("sequenceDiagram\n  A->>B: hi").is_err());
        assert!(import("<html><body>nope</body></html>").is_err());
    }
}
