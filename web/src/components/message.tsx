import type { ChatMessage } from '#/lib/chat-types'
import { MarkdownText } from './markdown'
import { ToolCard } from './tools/tool-card'
import {
  AquiferView,
  CatalogView,
  DistributionView,
  ProjectSimulationView,
  ProjectsView,
  QuestionsView,
  SimulationView,
  SurroundingsView,
  TableView,
} from './tools/views'

type Part = ChatMessage['parts'][number]

function renderPart(part: Part, key: string) {
  switch (part.type) {
    case 'text':
      return <MarkdownText key={key} text={part.text} />
    case 'tool-catalogoDatos':
      return (
        <ToolCard
          key={key}
          name="catalogoDatos"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <CatalogView output={part.output} />}
        </ToolCard>
      )
    case 'tool-buscarPreguntas':
      return (
        <ToolCard
          key={key}
          name="buscarPreguntas"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <QuestionsView output={part.output} />}
        </ToolCard>
      )
    case 'tool-distribucionRespuestas':
      return (
        <ToolCard
          key={key}
          name="distribucionRespuestas"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <DistributionView output={part.output} />}
        </ToolCard>
      )
    case 'tool-acuiferoEnPunto':
      return (
        <ToolCard
          key={key}
          name="acuiferoEnPunto"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <AquiferView output={part.output} />}
        </ToolCard>
      )
    case 'tool-buscarProyectos':
      return (
        <ToolCard
          key={key}
          name="buscarProyectos"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <ProjectsView output={part.output} />}
        </ToolCard>
      )
    case 'tool-entornoDePunto':
      return (
        <ToolCard
          key={key}
          name="entornoDePunto"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <SurroundingsView output={part.output} />}
        </ToolCard>
      )
    case 'tool-simularPanel':
      return (
        <ToolCard
          key={key}
          name="simularPanel"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <SimulationView output={part.output} />}
        </ToolCard>
      )
    case 'tool-simularProyecto':
      return (
        <ToolCard
          key={key}
          name="simularProyecto"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <ProjectSimulationView output={part.output} />}
        </ToolCard>
      )
    case 'tool-consultarTabla':
      return (
        <ToolCard
          key={key}
          name="consultarTabla"
          state={part.state}
          input={part.input}
          errorText={part.errorText}
        >
          {part.state === 'output-available' && <TableView output={part.output} />}
        </ToolCard>
      )
    default:
      return null
  }
}

export function Message({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
    return (
      <div className="msg user">
        <div>{text}</div>
      </div>
    )
  }
  return (
    <div className="msg assistant">
      {message.parts.map((part, i) => renderPart(part, `${message.id}-${i}`))}
    </div>
  )
}
