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
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Shape {
    id: String,
    r#type: String,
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
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    group_id: Option<String>,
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
    Icon,
}

#[derive(Deserialize)]
#[allow(dead_code)]
#[serde(deny_unknown_fields)]
struct Connector {
    id: String,
    r#type: String,
    from: String,
    to: String,
    #[serde(deserialize_with = "null_as_empty")]
    label: String,
    stroke: String,
    dashed: bool,
    arrow: Arrow,
    routing: Routing,
    #[serde(default, rename = "fromPort")]
    from_port: Option<Port>,
    #[serde(default, rename = "toPort")]
    to_port: Option<Port>,
    #[serde(default, rename = "groupId")]
    group_id: Option<String>,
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
    Smart,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Port {
    Top,
    Right,
    Bottom,
    Left,
}

// The global ConvertEmptyStringsToNull middleware turns a blank label or text into null before we see it.
fn null_as_empty<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(deserializer)?.unwrap_or_default())
}

const MAX_COORDINATE: f64 = 10_000_000.0;
const MAX_SIZE: f64 = 100_000.0;
const MAX_TEXT: usize = 5_000;

fn too_long(values: &[&str]) -> bool {
    values.iter().any(|value| value.len() > 64)
}

/// Icon keys look like `aws:lambda`. The client draws a placeholder for keys it doesn't know, so we only check the shape.
fn is_icon_key(key: &str) -> bool {
    let slug = |part: &str| {
        !part.is_empty()
            && part
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    };

    key.len() <= 64
        && key
            .split_once(':')
            .is_some_and(|(library, name)| slug(library) && slug(name))
}

impl Shape {
    fn has_valid_icon(&self) -> bool {
        match (&self.kind, self.icon.as_deref()) {
            (ShapeKind::Icon, Some(key)) => is_icon_key(key),
            (ShapeKind::Icon, None) => false,
            (_, icon) => icon.is_none(),
        }
    }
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

    fn group_id(&self) -> Option<&str> {
        match self {
            Element::Shape(shape) => shape.group_id.as_deref(),
            Element::Connector(connector) => connector.group_id.as_deref(),
        }
    }

    fn text_field(&self) -> &'static str {
        match self {
            Element::Shape(_) => "text",
            Element::Connector(_) => "label",
        }
    }

    /// Why the element's values would break the canvas for everyone, if they would...
    fn problem(&self) -> Option<&'static str> {
        if self
            .group_id()
            .is_some_and(|group| group.is_empty() || group.len() > 64)
        {
            return Some("Group IDs must be 1 to 64 characters.");
        }

        match self {
            Element::Shape(shape) => {
                if !(shape.w > 0.0 && shape.h > 0.0) {
                    Some("Shapes must have a positive width and height.")
                } else if shape.w > MAX_SIZE || shape.h > MAX_SIZE {
                    Some("This shape is too large.")
                } else if shape.x.abs() > MAX_COORDINATE || shape.y.abs() > MAX_COORDINATE {
                    Some("This shape is too far from the rest of the board.")
                } else if !(1.0..=500.0).contains(&shape.font_size) {
                    Some("The font size must be between 1 and 500.")
                } else if !shape.has_valid_icon() {
                    Some("Icon shapes need a library icon like aws:lambda, and other shapes can't have one.")
                } else if shape.text.chars().count() > MAX_TEXT || too_long(&[&shape.fill, &shape.stroke]) {
                    Some("This shape's text or colours are too long.")
                } else {
                    None
                }
            }
            Element::Connector(connector) => {
                if connector.from == connector.to {
                    Some("A connector must join two different shapes.")
                } else if connector.label.chars().count() > MAX_TEXT
                    || too_long(&[&connector.from, &connector.to, &connector.stroke])
                {
                    Some("This connector's label, ends or colour are too long.")
                } else {
                    None
                }
            }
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

        if let Some(problem) = element.problem() {
            return Err((key, problem));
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
    fn accepts_smart_routing_with_pinned_ports() {
        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
            "dashed": false, "arrow": "end", "routing": "smart", "fromPort": "right", "toPort": null, "z": 1
        });

        assert!(validated(HashMap::from([("c".to_string(), connector)])).is_ok());
    }

    #[test]
    fn rejects_an_unknown_port() {
        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
            "dashed": false, "arrow": "end", "routing": "smart", "toPort": "middle", "z": 1
        });

        assert!(validated(HashMap::from([("c".to_string(), connector)])).is_err());
    }

    #[test]
    fn rejects_a_connector_from_a_shape_to_itself() {
        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "a", "label": "", "stroke": "#4b5563",
            "dashed": false, "arrow": "end", "routing": "straight", "z": 1
        });

        assert!(validated(HashMap::from([("c".to_string(), connector)])).is_err());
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

    fn sticky() -> Value {
        json!({
            "id": "s", "type": "shape", "kind": "sticky", "x": 0, "y": 0, "w": 170, "h": 150,
            "text": "hi", "fill": "#fef08a", "stroke": "#1f2937", "fontSize": 15, "z": 1
        })
    }

    fn check(element: Value) -> Result<Value, (String, &'static str)> {
        validated(HashMap::from([("s".to_string(), element)]))
    }

    fn icon(key: Value) -> Value {
        json!({
            "id": "s", "type": "shape", "kind": "icon", "x": 0, "y": 0, "w": 64, "h": 64,
            "text": "Lambda", "fill": "#ea580c", "stroke": "#ea580c", "fontSize": 13, "z": 1, "icon": key
        })
    }

    #[test]
    fn icon_shapes_need_a_library_icon_key() {
        assert!(check(icon(json!("aws:lambda"))).is_ok());
        assert!(check(icon(json!("k8s:service-account"))).is_ok());

        for key in [
            json!(null),
            json!(""),
            json!("lambda"),
            json!("aws:"),
            json!("AWS:Lambda"),
            json!("aws:<b>"),
            json!(format!("aws:{}", "a".repeat(64))),
        ] {
            assert!(check(icon(key.clone())).is_err(), "{key} should be rejected");
        }

        let mut no_key = icon(json!("aws:s3"));
        no_key.as_object_mut().unwrap().remove("icon");
        assert!(check(no_key).is_err());
    }

    #[test]
    fn elements_can_belong_to_a_group() {
        let mut shape = sticky();
        shape["groupId"] = json!("g1");
        assert!(check(shape).is_ok());

        let connector = json!({
            "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
            "dashed": false, "arrow": "end", "routing": "smart", "groupId": "g1", "z": 1
        });
        assert!(validated(HashMap::from([("c".to_string(), connector)])).is_ok());

        for group in [json!(""), json!(7), json!("g".repeat(65))] {
            let mut shape = sticky();
            shape["groupId"] = group.clone();
            assert!(check(shape).is_err(), "{group} should be rejected");
        }
    }

    #[test]
    fn only_icon_shapes_carry_an_icon() {
        let mut element = sticky();
        element["icon"] = json!("aws:lambda");
        assert!(check(element).is_err());
    }

    #[test]
    fn rejects_unknown_fields_and_out_of_range_values() {
        assert!(check(sticky()).is_ok());

        for (field, value) in [
            ("junk", json!("x")),
            ("x", json!(1e300)),
            ("w", json!(1e9)),
            ("fontSize", json!(0)),
            ("fill", json!("#".repeat(65))),
            ("text", json!("a".repeat(5_001))),
        ] {
            let mut element = sticky();
            element[field] = value;
            assert!(check(element).is_err(), "{field} should be rejected");
        }
    }
}
