import { render } from 'preact';
import { loadCatalogue } from './catalogue';
import { startQueue } from './pending';
import { openStore } from './store';
import './styles.css';
import { App } from './ui/app';
import { toast } from './ui/kit';

const root = document.getElementById('app')!;

openStore().then(
  () => {
    render(<App />, root);
    startQueue();
    // Ready before the first letter is typed, without slowing down opening the app.
    setTimeout(() => void loadCatalogue().catch(() => {}), 1500);
  },
  () => {
    root.textContent = 'The app couldn’t open its storage. Close it and open it again. If that doesn’t help, restart the phone.';
  },
);

addEventListener('unhandledrejection', () => toast('That couldn’t be saved. Try again.'));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;
  void navigator.serviceWorker.register('./sw.js').then((reg?: ServiceWorkerRegistration) => {
    if (!reg) return; // Blocked by the browser: the app still works, just not offline.
    // New versions are swapped in while the app is in the background and nothing is half entered.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return void reg.update().catch(() => {});
      if (!document.documentElement.dataset.busy) reg.waiting?.postMessage('update');
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => hadWorker && location.reload());
}
