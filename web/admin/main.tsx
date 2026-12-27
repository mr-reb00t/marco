// first: the path Marco is served under in Home Assistant's sidebar (shared/base.ts)
import '../shared/base';
import { render } from 'preact';
import { App } from './App';
import '@fontsource-variable/inter';
import '../shared/emoji-font.css';
import './styles.css';
import './styles2.css';
import './styles-family.css';

render(<App />, document.getElementById('app')!);
