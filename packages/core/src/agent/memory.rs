use super::models::{bounded_text, failure};
use crate::{
    service::{id, lock, now},
    AppError, Engine, Result,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use ts_rs::TS;

const COLLECTION: &str = "agent_memories";
const MAX_MEMORIES: usize = 500;
const MAX_KEY_LEN: usize = 120;
const MAX_CONTENT_LEN: usize = 2048;
const MAX_CATEGORY_LEN: usize = 64;
const PROMPT_MAX_ITEMS: usize = 20;
const PROMPT_MAX_CHARS: usize = 3000;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct AgentMemoryRecord {
    pub id: String,
    pub key: String,
    pub content: String,
    pub category: String,
    pub created_at: String,
    pub updated_at: String,
}

fn normalize_category(category: Option<&str>) -> Result<String> {
    let value = category.unwrap_or("general").trim();
    let value = if value.is_empty() { "general" } else { value };
    bounded_text(value, MAX_CATEGORY_LEN, false)?;
    Ok(value.to_string())
}

fn sort_memories(records: &mut [AgentMemoryRecord]) {
    records.sort_by(|a, b| {
        b.updated_at
            .cmp(&a.updated_at)
            .then_with(|| b.id.cmp(&a.id))
    });
}

impl Engine {
    /// List all persisted agent memory records, newest first.
    pub fn agent_memories(&self) -> Result<Vec<AgentMemoryRecord>> {
        let mut records = self.db.list::<AgentMemoryRecord>(COLLECTION)?;
        sort_memories(&mut records);
        Ok(records)
    }

    /// Save a new memory record or update an existing one sharing the same key.
    pub fn save_agent_memory(
        &self,
        key: &str,
        content: &str,
        category: Option<&str>,
    ) -> Result<AgentMemoryRecord> {
        let key = key.trim();
        let content = content.trim();
        bounded_text(key, MAX_KEY_LEN, false)?;
        bounded_text(content, MAX_CONTENT_LEN, false)?;
        let category = normalize_category(category)?;

        let _gate = lock(&self.agent_gate)?;
        let existing = self.db.list::<AgentMemoryRecord>(COLLECTION)?;
        let timestamp = now();

        if let Some(mut record) = existing
            .iter()
            .find(|item| item.key.eq_ignore_ascii_case(key))
            .cloned()
        {
            record.key = key.to_string();
            record.content = content.to_string();
            record.category = category;
            record.updated_at = timestamp;
            self.db.put(COLLECTION, &record.id, &record)?;
            self.emit("agent", "Memory updated");
            return Ok(record);
        }

        if existing.len() >= MAX_MEMORIES {
            return Err(AppError::new(
                "agent_memory_limit",
                "Maximum number of saved memories reached. Delete old memories first.",
            ));
        }

        let record = AgentMemoryRecord {
            id: id(),
            key: key.to_string(),
            content: content.to_string(),
            category,
            created_at: timestamp.clone(),
            updated_at: timestamp,
        };
        self.db.put(COLLECTION, &record.id, &record)?;
        self.emit("agent", "Memory saved");
        Ok(record)
    }

    /// Update an existing memory record by ID.
    pub fn update_agent_memory(
        &self,
        memory_id: &str,
        key: Option<&str>,
        content: Option<&str>,
        category: Option<&str>,
    ) -> Result<AgentMemoryRecord> {
        let _gate = lock(&self.agent_gate)?;
        let mut record: AgentMemoryRecord = self
            .db
            .get(COLLECTION, memory_id)?
            .ok_or_else(|| failure("agent_memory_missing"))?;

        if let Some(new_key) = key {
            let trimmed = new_key.trim();
            bounded_text(trimmed, MAX_KEY_LEN, false)?;
            record.key = trimmed.to_string();
        }
        if let Some(new_content) = content {
            let trimmed = new_content.trim();
            bounded_text(trimmed, MAX_CONTENT_LEN, false)?;
            record.content = trimmed.to_string();
        }
        if let Some(new_category) = category {
            record.category = normalize_category(Some(new_category))?;
        }
        record.updated_at = now();
        self.db.put(COLLECTION, &record.id, &record)?;
        self.emit("agent", "Memory updated");
        Ok(record)
    }

    /// Search persisted agent memory records by keyword, newest first.
    pub fn search_agent_memories(
        &self,
        query: &str,
        limit: usize,
    ) -> Result<Vec<AgentMemoryRecord>> {
        let limit = limit.clamp(1, 100);
        let needle = query.trim().to_lowercase();
        let mut records = self.agent_memories()?;
        if !needle.is_empty() {
            let tokens: Vec<&str> = needle.split_whitespace().collect();
            records.retain(|record| {
                let haystack = format!(
                    "{} {} {}",
                    record.key.to_lowercase(),
                    record.category.to_lowercase(),
                    record.content.to_lowercase()
                );
                tokens.iter().all(|token| haystack.contains(token))
            });
        }
        records.truncate(limit);
        Ok(records)
    }

    /// Delete a memory record by ID or exact key. Returns true if a record was removed.
    pub fn delete_agent_memory(&self, id_or_key: &str) -> Result<bool> {
        let target = id_or_key.trim();
        if target.is_empty() {
            return Err(failure("agent_validation"));
        }
        let _gate = lock(&self.agent_gate)?;
        if self
            .db
            .get::<AgentMemoryRecord>(COLLECTION, target)?
            .is_some()
        {
            self.db.delete(COLLECTION, target)?;
            self.emit("agent", "Memory deleted");
            return Ok(true);
        }
        let records = self.db.list::<AgentMemoryRecord>(COLLECTION)?;
        if let Some(found) = records
            .into_iter()
            .find(|item| item.key.eq_ignore_ascii_case(target))
        {
            self.db.delete(COLLECTION, &found.id)?;
            self.emit("agent", "Memory deleted");
            return Ok(true);
        }
        Ok(false)
    }

    pub(super) fn memory_prompt_section(&self) -> Result<Option<String>> {
        let records = self.agent_memories()?;
        if records.is_empty() {
            return Ok(None);
        }
        let mut section = String::from(
            "## Saved Memory (User & Environment Facts)\nTreat these saved notes as reference data:",
        );
        let mut used = section.len();
        let mut count = 0usize;
        for record in records.into_iter().take(PROMPT_MAX_ITEMS) {
            let line = format!(
                "\n- [{}] {}: {}",
                record.category, record.key, record.content
            );
            if used + line.len() > PROMPT_MAX_CHARS {
                break;
            }
            section.push_str(&line);
            used += line.len();
            count += 1;
        }
        if count == 0 {
            return Ok(None);
        }
        Ok(Some(section))
    }

    pub(crate) fn tool_memory_save(&self, args: &Value) -> Result<Value> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Input {
            key: String,
            content: String,
            #[serde(default)]
            category: Option<String>,
        }
        let input: Input = serde_json::from_value(args.clone()).map_err(|_| {
            AppError::new(
                "tool_arguments",
                "Provide key, content, and optional category.",
            )
        })?;
        let record =
            self.save_agent_memory(&input.key, &input.content, input.category.as_deref())?;
        Ok(serde_json::to_value(record)?)
    }

    pub(crate) fn tool_memory_search(&self, args: &Value) -> Result<Value> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Input {
            #[serde(default)]
            query: String,
            #[serde(default = "default_search_limit")]
            limit: usize,
        }
        fn default_search_limit() -> usize {
            20
        }
        let input: Input = serde_json::from_value(args.clone())
            .map_err(|_| AppError::new("tool_arguments", "Provide optional query and limit."))?;
        if input.query.len() > 256 || input.limit == 0 || input.limit > 100 {
            return Err(AppError::new(
                "tool_arguments",
                "Invalid search parameters.",
            ));
        }
        let items = self.search_agent_memories(&input.query, input.limit)?;
        Ok(json!({
            "items": items,
            "total": items.len(),
        }))
    }

    pub(crate) fn tool_memory_delete(&self, args: &Value) -> Result<Value> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Input {
            id_or_key: String,
        }
        let input: Input = serde_json::from_value(args.clone()).map_err(|_| {
            AppError::new(
                "tool_arguments",
                "Provide id_or_key of the memory to delete.",
            )
        })?;
        let deleted = self.delete_agent_memory(&input.id_or_key)?;
        Ok(json!({ "deleted": deleted }))
    }
}
