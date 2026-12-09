import {
  LayoutDashboard,
  AlertTriangle,
  Bot,
  ClipboardList,
  Package,
  Truck,
  Route,
  MapPin,
} from 'lucide-react';

export const NAVIGATION_ITEMS = [
  {
    path: '/',
    label: 'Overview',
    icon: LayoutDashboard,
    description: 'Command center KPIs, active alerts, and Phase 1 system readiness.',
  },
  {
    path: '/disasters',
    label: 'Disaster Monitoring',
    icon: AlertTriangle,
    description: 'Real-time hazard feeds, severity triage, and affected zone boundaries.',
  },
  {
    path: '/agents',
    label: 'AI Agents',
    icon: Bot,
    description: 'Autonomous swarm agents, communication flow, and execution telemetry.',
  },
  {
    path: '/requests',
    label: 'Relief Requests',
    icon: ClipboardList,
    description: 'Prioritized SOS and shelter supply requests from affected areas.',
  },
  {
    path: '/inventory',
    label: 'Inventory',
    icon: Package,
    description: 'Regional depot stock levels, reservations, and shortage alerts.',
  },
  {
    path: '/fleet',
    label: 'Fleet Management',
    icon: Truck,
    description: 'Emergency vehicles, payload capacities, and dispatch readiness.',
  },
  {
    path: '/routes',
    label: 'Route Planning',
    icon: Route,
    description: 'Hazard-aware routing powered by Google Maps Platform.',
  },
  {
    path: '/deliveries',
    label: 'Delivery Tracking',
    icon: MapPin,
    description: 'Live convoy telemetry, ETA tracking, and proof of delivery.',
  },
];
