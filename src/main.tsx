import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { loadData } from './data.ts';
import { Icon } from './components/ui.tsx';
import './styles/main.css';

const root = createRoot(document.getElementById('root')!);

function load() {
  root.render(<div className="loading-screen" role="status"><Icon name="mark" size={31} /> 正在读取峡谷数据…</div>);
  loadData().then((data) => root.render(<App data={data} />)).catch((error: unknown) => {
    root.render(<div className="loading-screen" role="alert">
      <Icon name="info" size={24} />
      <span>{error instanceof Error ? error.message : '无法读取峡谷数据'}</span>
      <button type="button" className="button button-outline" onClick={load}>重试</button>
    </div>);
  });
}

load();
