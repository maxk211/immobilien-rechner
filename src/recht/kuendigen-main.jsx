import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { KuendigenPage } from './RechtSeiten.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><KuendigenPage /></StrictMode>);
