import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

// اعمال تم قبل از Render شدن React
const savedTheme = localStorage.getItem('theme');
const initialTheme = savedTheme === 'dark' ? 'dark' : 'light';

document.documentElement.classList.toggle('dark', initialTheme === 'dark');

createRoot(document.getElementById('root')).render(
  // <StrictMode>
  <App />,
  // </StrictMode>,
);
