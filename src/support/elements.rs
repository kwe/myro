use std::collections::HashMap;

use serde::{Deserialize, Deserializer};
use serde_json::{Map, Value};

/// The shape every stored board element must have, so a bad write can't break the canvas for everyone else...
enum Element {
    Shape(Shape),
    Connector(Connector),
}

#[derive(Deserialize)]
#[allow(dead_code)]
#[serde(rename_all = "camelCase")]
struct Shape {
    id: String,
    kind: ShapeKind,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    #[serde(deserialize_with = "null_as_empty")]
    text: String,
    fill: String,
    stroke: String,
    font_size: f64,
    z: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum ShapeKind {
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

#[derive(Deserialize)]
#[allow(dead_code)]
struct Connector {
    id: String,
    from: String,
    to: String,
    #[serde(deserialize_with = "null_as_empty")]
    label: String,
    stroke: String,
    dashed: bool,
    arrow: Arrow,
    routing: Routing,
    z: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Arrow {
    End,
    Both,
    None,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Routing {
    Straight,
    Elbow,
}

// The global ConvertEmptyStringsToNull middleware turns a blank label or text into null before we see it.
fn null_as_empty<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(deserializer)?.unwrap_or_default())
}

impl Element {
    // Dispatch on `type` by hand: serde's internally tagged enums can't read numbers under serde_json's arbitrary_precision...
    fn parse(value: &Value) -> Option<Self> {
        match value.get("type")?.as_str()? {
            "shape" => serde_json::from_value(value.clone()).ok().map(Element::Shape),
            "connector" => serde_json::from_value(value.clone()).ok().map(Element::Connector),
            _ => None,
        }
    }

    fn id(&self) -> &str {
        match self {
            Element::Shape(shape) => &shape.id,
            Element::Connector(connector) => &connector.id,
        }
    }

    fn text_field(&self) -> &'static str {
        match self {
            Element::Shape(_) => "text",
            Element::Connector(_) => "label",
        }
    }

    fn is_sized(&self) -> bool {
        match self {
            Element::Shape(shape) => shape.w > 0.0 && shape.h > 0.0,
            Element::Connector(_) => true,
        }
    }
}

/// Checks a map of elements keyed by ID, returning the first bad key and why, or the map as a JSON object...
pub fn validated(elements: HashMap<String, Value>) -> Result<Value, (String, &'static str)> {
    let mut map = Map::with_capacity(elements.len());

    for (key, mut value) in elements {
        if key.is_empty() || key.len() > 64 {
            return Err((key, "Element IDs must be 1 to 64 characters."));
        }

        let Some(element) = Element::parse(&value) else {
            return Err((key, "This is not a valid shape or connector."));
        };

        if element.id() != key {
            return Err((key, "The element's id must match its key."));
        }

        if !element.is_sized() {
            return Err((key, "Shapes must have a positive width and height."));
        }

        let field = element.text_field();
        if value[field].is_null() {
            value[field] = Value::String(String::new());
        }

        map.insert(key, value);
    }

    Ok(Value::Object(map))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn accepts_template_elements_with_large_z_values() {
        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
            "dashed": true, "arrow": "end", "routing": "elbow", "z": 1796552798573u64
        });

        assert!(validated(HashMap::from([("c".to_string(), connector)])).is_ok());
    }

    #[test]
    fn stores_a_blank_label_as_an_empty_string() {
        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "b", "label": null, "stroke": "#4b5563",
            "dashed": false, "arrow": "end", "routing": "straight", "z": 1
        });

        let elements = validated(HashMap::from([("c".to_string(), connector)])).unwrap();
        assert_eq!(elements["c"]["label"], "");
    }
}
