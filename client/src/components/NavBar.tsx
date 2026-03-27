// ============================================================
// NavBar — dark sidebar navigation
// ============================================================

import { NavLink } from 'react-router-dom';

interface NavItem {
  to: string;
  label: string;
  icon: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: '⊞' },
  { to: '/devices', label: 'Devices', icon: '⚡' },
  { to: '/chat', label: 'Chat', icon: '💬' },
  { to: '/whatsapp', label: 'WhatsApp', icon: '📱' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

export default function NavBar() {
  return (
    <nav className="w-56 min-h-screen bg-gray-800 flex flex-col py-6 px-3 gap-1 shrink-0">
      <div className="px-3 mb-6">
        <span className="text-indigo-400 font-bold text-lg tracking-tight">DeviceManager</span>
      </div>
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
              isActive
                ? 'bg-indigo-600 text-white'
                : 'text-gray-400 hover:bg-gray-700 hover:text-white'
            }`
          }
        >
          <span className="text-base">{item.icon}</span>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
