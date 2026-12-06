import { render } from 'preact'
import { App } from './app'
import { bootstrap } from './state/store'
import './styles.css'

render(<App />, document.getElementById('app')!)
void bootstrap()
