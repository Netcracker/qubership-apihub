// eslint-disable-next-line filenames/no-index
import 'unfonts.css'
import '@netcracker/qubership-apihub-api-doc-viewer/dist/style.css'
import { App } from './App'
import { createRoot } from 'react-dom/client'
import { configureMonacoEnvironment } from '@netcracker/qubership-apihub-ui-shared/app/monacoEnvironment'
import { enableMocking } from './mocks/enable-mocking'

configureMonacoEnvironment()
await enableMocking()

const container = document.createElement('div')
document.body.appendChild(container)
createRoot(container).render(<App/>)
