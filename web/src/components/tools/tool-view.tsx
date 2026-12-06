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
} from './views'
import { BlocksView } from '../generative/blocks'
import { BuildingView } from '../generative/building'
import { SceneView } from '../generative/scene'
import { FichaView } from './ficha'
import { FilesView, FileView, WebPageView, WebResultsView } from './places'

export function ToolView({ part }: { part: ToolPart }) {
  if (part.state === 'output-error') return null
  if (part.state !== 'output-available')
    return (
      <div
        className="tool-skeleton"
        data-tool={part.type.slice(5)}
        aria-busy="true"
        aria-label="Cargando resultado"
      >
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
    case 'tool-buscarWeb':
      return <WebResultsView output={part.output} />
    case 'tool-leerPagina':
      return <WebPageView output={part.output} />
    case 'tool-buscarArchivos':
      return <FilesView output={part.output} />
    case 'tool-leerArchivo':
      return <FileView output={part.output} />
    case 'tool-mostrar':
      return <BlocksView output={part.output} />
    case 'tool-ilustrarProyecto':
      return <SceneView output={part.output} />
    case 'tool-mostrarEdificio':
      return <BuildingView output={part.output} />
    case 'tool-fichaDireccion':
      return <FichaView output={part.output} />
    default:
      return null
  }
}
