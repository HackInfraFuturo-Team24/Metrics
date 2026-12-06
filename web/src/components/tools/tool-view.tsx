import type { ToolPart } from '#/lib/flow'
import {
  AquiferView,
  BacktestView,
  CatalogView,
  DistributionView,
  GeocodeView,
  PlacesView,
  ProjectSimulationView,
  ProjectsView,
  QuestionsView,
  SimulationView,
  SurroundingsView,
  TableView,
  WebFetchView,
  WebSearchView,
} from './views'

export function ToolView({ part }: { part: ToolPart }) {
  if (part.state === 'output-error') return null
  if (part.state !== 'output-available')
    return (
      <div className="tool-skeleton" aria-busy="true" aria-label="Cargando resultado">
        <span />
        <span />
        <span />
      </div>
    )
  switch (part.type) {
    case 'tool-catalogoDatos':
      return <CatalogView output={part.output} />
    case 'tool-buscarPreguntas':
      return <QuestionsView output={part.output} />
    case 'tool-distribucionRespuestas':
      return <DistributionView output={part.output} />
    case 'tool-acuiferoEnPunto':
      return <AquiferView output={part.output} />
    case 'tool-buscarProyectos':
      return <ProjectsView output={part.output} />
    case 'tool-entornoDePunto':
      return <SurroundingsView output={part.output} />
    case 'tool-simularPanel':
      return <SimulationView output={part.output} />
    case 'tool-simularProyecto':
      return <ProjectSimulationView output={part.output} />
    case 'tool-consultarTabla':
      return <TableView output={part.output} />
    case 'tool-validarConCasosReales':
      return <BacktestView output={part.output} />
    case 'tool-buscarLugar':
      return <PlacesView output={part.output} />
    case 'tool-geocodificar':
      return <GeocodeView output={part.output} />
    case 'tool-web_search':
      return <WebSearchView output={part.output} />
    case 'tool-web_fetch':
      return <WebFetchView output={part.output} />
    default:
      return null
  }
}
