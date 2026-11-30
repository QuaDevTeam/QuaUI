use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageProvenance {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_package_id: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub required_runtime_packages: BTreeSet<String>,
}

impl PackageProvenance {
    pub fn is_empty(&self) -> bool {
        self.content_package_id.is_none() && self.required_runtime_packages.is_empty()
    }

    pub fn package_ids(&self) -> BTreeSet<String> {
        let mut package_ids = self
            .safe_required_runtime_packages()
            .map(ToString::to_string)
            .collect::<BTreeSet<_>>();
        if let Some(package_id) = self.safe_content_package_id() {
            package_ids.insert(package_id.to_string());
        }
        package_ids
    }

    pub fn safe_content_package_id(&self) -> Option<&str> {
        self.content_package_id
            .as_deref()
            .filter(|package_id| is_safe_native_package_id(package_id))
    }

    pub fn safe_required_runtime_packages(&self) -> impl Iterator<Item = &str> {
        self.required_runtime_packages
            .iter()
            .map(String::as_str)
            .filter(|package_id| is_safe_native_package_id(package_id))
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct FontFamilyProjection {
    pub families: Vec<String>,
}

impl FontFamilyProjection {
    pub fn new<I, S>(families: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        Self {
            families: families.into_iter().map(Into::into).collect(),
        }
    }
}

impl From<&str> for FontFamilyProjection {
    fn from(family: &str) -> Self {
        Self::new([family])
    }
}

impl From<String> for FontFamilyProjection {
    fn from(family: String) -> Self {
        Self::new([family])
    }
}

impl<S: Into<String>, const N: usize> From<[S; N]> for FontFamilyProjection {
    fn from(families: [S; N]) -> Self {
        Self::new(families)
    }
}

impl<S: Into<String>> From<Vec<S>> for FontFamilyProjection {
    fn from(families: Vec<S>) -> Self {
        Self::new(families)
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum FontWeightProjection {
    Number(u16),
    Keyword(String),
}

impl FontWeightProjection {
    pub fn number(weight: u16) -> Self {
        Self::Number(weight)
    }

    pub fn keyword(keyword: impl Into<String>) -> Self {
        Self::Keyword(keyword.into())
    }
}

pub fn is_safe_native_package_id(package_id: &str) -> bool {
    if package_id.trim().is_empty()
        || package_id.trim() != package_id
        || package_id.chars().any(char::is_control)
        || package_id.contains(['?', '#'])
        || package_id.starts_with('/')
    {
        return false;
    }

    let normalized = package_id.replace('\\', "/");
    if normalized.split('/').any(|segment| segment == "..")
        || package_id.contains("..")
        || package_id.contains(['/', '\\'])
        || !package_id.chars().any(|char| char.is_ascii_alphanumeric())
        || !starts_and_ends_with_ascii_alphanumeric(package_id)
    {
        return false;
    }

    package_id
        .chars()
        .all(|char| char.is_ascii_alphanumeric() || matches!(char, '.' | '-' | '_'))
}

fn starts_and_ends_with_ascii_alphanumeric(value: &str) -> bool {
    matches!(
        (value.chars().next(), value.chars().next_back()),
        (Some(first), Some(last)) if first.is_ascii_alphanumeric() && last.is_ascii_alphanumeric()
    )
}
