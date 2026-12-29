use super::models::{bounded_text, failure};
use crate::{
    service::{id, lock, now},
    AppError, Engine, Result,
};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

const PERSONA_COLLECTION: &str = "agent_persona";
const PERSONA_KEY: &str = "default";
const SKILLS_COLLECTION: &str = "agent_skills";
const MAX_SKILLS: usize = 50;
const PROMPT_MAX_SKILLS: usize = 10;
const PROMPT_MAX_SKILLS_CHARS: usize = 4000;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct AgentPersona {
    pub name: String,
    pub tone: String,
    pub instructions: String,
    pub updated_at: String,
}

impl Default for AgentPersona {
    fn default() -> Self {
        Self {
            name: "MoviePilot Assistant".to_string(),
            tone: "helpful, concise, accurate".to_string(),
            instructions: String::new(),
            updated_at: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct AgentSkill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub instructions: String,
    pub enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

impl Engine {
    /// Return the configured assistant persona or the default persona.
    pub fn agent_persona(&self) -> Result<AgentPersona> {
        Ok(self
            .db
            .get::<AgentPersona>(PERSONA_COLLECTION, PERSONA_KEY)?
            .unwrap_or_default())
    }

    /// Persist assistant persona configuration.
    pub fn save_agent_persona(&self, mut persona: AgentPersona) -> Result<AgentPersona> {
        persona.name = persona.name.trim().to_string();
        persona.tone = persona.tone.trim().to_string();
        persona.instructions = persona.instructions.trim().to_string();
        bounded_text(&persona.name, 100, false)?;
        bounded_text(&persona.tone, 256, true)?;
        bounded_text(&persona.instructions, 2048, true)?;
        persona.updated_at = now();

        let _gate = lock(&self.agent_gate)?;
        self.db.put(PERSONA_COLLECTION, PERSONA_KEY, &persona)?;
        self.emit("agent", "Assistant persona saved");
        Ok(persona)
    }

    /// Reset assistant persona back to defaults.
    pub fn reset_agent_persona(&self) -> Result<AgentPersona> {
        let _gate = lock(&self.agent_gate)?;
        self.db.delete(PERSONA_COLLECTION, PERSONA_KEY)?;
        self.emit("agent", "Assistant persona reset");
        Ok(AgentPersona::default())
    }

    /// List all persisted reusable agent skills, sorted by name.
    pub fn agent_skills(&self) -> Result<Vec<AgentSkill>> {
        let mut skills = self.db.list::<AgentSkill>(SKILLS_COLLECTION)?;
        skills.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
        Ok(skills)
    }

    /// Create or update a reusable agent skill.
    pub fn save_agent_skill(&self, mut skill: AgentSkill) -> Result<AgentSkill> {
        skill.name = skill.name.trim().to_string();
        skill.description = skill.description.trim().to_string();
        skill.instructions = skill.instructions.trim().to_string();
        bounded_text(&skill.name, 100, false)?;
        bounded_text(&skill.description, 512, false)?;
        bounded_text(&skill.instructions, 2048, false)?;

        let _gate = lock(&self.agent_gate)?;
        let timestamp = now();
        if skill.id.trim().is_empty() {
            let existing = self.db.list::<AgentSkill>(SKILLS_COLLECTION)?;
            if existing.len() >= MAX_SKILLS {
                return Err(AppError::new(
                    "agent_skill_limit",
                    "Maximum number of agent skills reached.",
                ));
            }
            if existing
                .iter()
                .any(|item| item.name.eq_ignore_ascii_case(&skill.name))
            {
                return Err(failure("agent_validation"));
            }
            skill.id = id();
            skill.created_at = timestamp.clone();
            skill.updated_at = timestamp;
        } else {
            let previous: AgentSkill = self
                .db
                .get(SKILLS_COLLECTION, &skill.id)?
                .ok_or_else(|| failure("agent_skill_missing"))?;
            skill.created_at = previous.created_at;
            skill.updated_at = timestamp;
        }

        self.db.put(SKILLS_COLLECTION, &skill.id, &skill)?;
        self.emit("agent", "Agent skill saved");
        Ok(skill)
    }

    /// Delete a reusable agent skill by ID.
    pub fn delete_agent_skill(&self, skill_id: &str) -> Result<bool> {
        let target = skill_id.trim();
        if target.is_empty() {
            return Err(failure("agent_validation"));
        }
        let _gate = lock(&self.agent_gate)?;
        if self
            .db
            .get::<AgentSkill>(SKILLS_COLLECTION, target)?
            .is_some()
        {
            self.db.delete(SKILLS_COLLECTION, target)?;
            self.emit("agent", "Agent skill deleted");
            return Ok(true);
        }
        Ok(false)
    }

    pub(super) fn persona_and_skills_prompt_section(&self) -> Result<Option<String>> {
        let mut parts = Vec::new();
        if let Some(persona) = self
            .db
            .get::<AgentPersona>(PERSONA_COLLECTION, PERSONA_KEY)?
        {
            let mut block = format!("## Persona\nName: {}", persona.name);
            if !persona.tone.is_empty() {
                block.push_str(&format!("\nTone: {}", persona.tone));
            }
            if !persona.instructions.is_empty() {
                block.push_str(&format!("\nInstructions: {}", persona.instructions));
            }
            parts.push(block);
        }

        let enabled_skills: Vec<AgentSkill> = self
            .agent_skills()?
            .into_iter()
            .filter(|skill| skill.enabled)
            .collect();
        if !enabled_skills.is_empty() {
            let mut section = String::from("## Active Skills");
            let mut used = section.len();
            let mut count = 0usize;
            for skill in enabled_skills.into_iter().take(PROMPT_MAX_SKILLS) {
                let entry = format!(
                    "\n- **{}** ({}): {}",
                    skill.name, skill.description, skill.instructions
                );
                if used + entry.len() > PROMPT_MAX_SKILLS_CHARS {
                    break;
                }
                section.push_str(&entry);
                used += entry.len();
                count += 1;
            }
            if count > 0 {
                parts.push(section);
            }
        }

        if parts.is_empty() {
            Ok(None)
        } else {
            Ok(Some(parts.join("\n\n")))
        }
    }
}
