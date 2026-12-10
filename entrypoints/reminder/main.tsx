import { createRoot } from 'react-dom/client';
import { Popup } from '@/components/Popup';

// The reminder window shows the same summary as the toolbar popup, with a way to dismiss it.
createRoot(document.getElementById('root')!).render(<Popup reminder />);
