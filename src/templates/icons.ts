import type { ComponentType } from 'react'
import { BrainCircuit, CalendarCheck, Columns3, Cpu, Database, GitFork, Grid2x2, Lightbulb, RotateCcw } from 'lucide-react'

export const TEMPLATE_ICONS: Record<string, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  flowchart: GitFork,
  er: Database,
  mindmap: BrainCircuit,
  kanban: Columns3,
  retro: RotateCcw,
  swot: Grid2x2,
  habits: CalendarCheck,
  logic: Cpu,
  brainstorm: Lightbulb,
}
