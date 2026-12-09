import { Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import DisasterMonitoringPage from './pages/DisasterMonitoringPage.jsx';
import AgentsPage from './pages/AgentsPage.jsx';
import ReliefRequestsPage from './pages/ReliefRequestsPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import FleetPage from './pages/FleetPage.jsx';
import RoutePlanningPage from './pages/RoutePlanningPage.jsx';
import DeliveryTrackingPage from './pages/DeliveryTrackingPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/disasters" element={<DisasterMonitoringPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/requests" element={<ReliefRequestsPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/fleet" element={<FleetPage />} />
        <Route path="/routes" element={<RoutePlanningPage />} />
        <Route path="/deliveries" element={<DeliveryTrackingPage />} />
      </Route>
    </Routes>
  );
}
