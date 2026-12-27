// first: the path Marco is served under in Home Assistant's sidebar (shared/base.ts)
import '../shared/base';
import { render } from 'preact';
import { App } from './App';
import '@fontsource-variable/inter';
import '../shared/emoji-font.css';
import './styles.css';
import './styles2.css';
import './styles-family.css';
import './styles-shell.css';
import './styles-pages.css';
import './styles-sources.css';
import './styles-legible.css';

render(<App />, document.getElementById('app')!);
