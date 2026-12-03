# Skill: Gemini AI Agents

## Purpose
Orchestrate CA360 AI's 12 specialized agents using `@google/genai` (`gemini-4-hydrogen`) with structured outputs and human-in-the-loop governance.

## Instructions
- Execute all `@google/genai` calls strictly on Express `/api/ai/*` routes.
- Route requests through Chief AI Manager or directly to specialized domain agents (GST, Income Tax, Audit, Accounting, Document, Communication, Calendar, Research, HR, Growth, Quality Control).
- Require explicit human approval in `/aiLogs` before any external communication or filing draft finalization.
