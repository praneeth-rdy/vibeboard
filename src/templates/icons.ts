import type { ComponentType } from 'react'
import { ConnectorIcon, FlowchartIcon, FrameIcon, HabitTrackerIcon, LogicGateIcon, MindMapIcon, SchemaIcon, StickyNoteIcon, TodoIcon } from '../brand/icons'

/** Brand icons for templates (the brand book reserves them for templates, docs and onboarding). */
export const TEMPLATE_ICONS: Record<string, ComponentType<{ size?: number }>> = {
  flowchart: FlowchartIcon,
  er: SchemaIcon,
  mindmap: MindMapIcon,
  kanban: TodoIcon,
  retro: StickyNoteIcon,
  swot: FrameIcon,
  habits: HabitTrackerIcon,
  logic: LogicGateIcon,
  brainstorm: ConnectorIcon,
}
