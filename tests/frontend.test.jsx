// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../client/src/context/AuthContext.jsx';
import { setAuthToken } from '../client/src/services/apiClient.js';
import App from '../client/src/App.jsx';
import LoadingState from '../client/src/components/common/LoadingState.jsx';
import ErrorState from '../client/src/components/common/ErrorState.jsx';

function createMockFetchResponse(url) {
  if (url.includes('/api/auth/demo') || url.includes('/api/auth/me')) {
    return {
      success: true,
      storageMode: 'simulation',
      data: {
        token: 'mock-viewer-token',
        user: {
          id: 'demo-viewer',
          email: 'viewer-demo@reliefswarm.local',
          role: 'VIEWER',
          canApproveDispatches: false,
        },
      },
    };
  }
  if (url.includes('/api/health')) {
    return {
      success: true,
      status: 'ok',
      service: 'reliefswarm-ai-api',
      storageMode: 'simulation',
      environment: 'test',
    };
  }
  if (url.includes('/api/overview')) {
    return {
      success: true,
      storageMode: 'simulation',
      data: {
        stats: {
          activeDisastersCount: 1,
          affectedAreasCount: 1,
          openRequestsCount: 1,
          totalAffectedPopulation: 4200,
          totalAvailableUnits: 1330,
          totalReservedUnits: 0,
          lowStockCount: 0,
          vehicleStats: { total: 3, available: 3 },
          deliveryStats: { pendingApproval: 0, inTransit: 0, delivered: 0 },
        },
        activeDisasters: [
          {
            id: 'dis-1',
            title: 'Coastal Monsoon Surge Watch (Simulated)',
            type: 'flood',
            severity: 'moderate',
            status: 'monitoring',
            epicenter: { lat: 13.04, lng: 80.24 },
            radiusKm: 8,
          },
        ],
        affectedAreas: [],
        blockedRoads: [],
        depots: [],
        vehicles: [],
        agents: [],
        recentActivities: [],
      },
    };
  }
  if (url.includes('/api/routes')) {
    return {
      success: true,
      data: [],
      depots: [{ id: 'depot-north', name: 'North Metro Hub', location: { lat: 13.08, lng: 80.27 }, address: 'North' }],
      affectedAreas: [],
      blockedRoads: [],
    };
  }
  if (url.includes('/api/inventory')) {
    return {
      success: true,
      data: [],
      summary: { totalStock: 1330, totalAvailable: 1330, totalReserved: 0, byCategory: [] },
      shortageAlerts: [],
      depots: [],
    };
  }
  if (url.includes('/api/agents')) {
    return { success: true, count: 0, data: [], logs: [] };
  }
  return { success: true, data: [], affectedAreas: [], blockedRoads: [], depots: [] };
}

describe('Frontend Command Center Rendering Across All Routes', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockImplementation(async (url) => ({
      ok: true,
      json: async () => createMockFetchResponse(String(url)),
    }));
  });

  afterEach(() => {
    setAuthToken(null);
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders ReliefSwarm AI shell, all 8 navigation links, and dashboard KPIs', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    );

    const expectedNavLabels = [
      'Overview',
      'Disaster Monitoring',
      'AI Agents',
      'Relief Requests',
      'Inventory',
      'Fleet Management',
      'Route Planning',
      'Delivery Tracking',
    ];

    for (const label of expectedNavLabels) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }

    await waitFor(() => {
      expect(screen.getByText('ReliefSwarm AI Operations Dashboard')).toBeInTheDocument();
      expect(screen.getByText('4,200')).toBeInTheDocument();
      expect(screen.getByText('API Online')).toBeInTheDocument();
    });
  });

  it('renders Route Planning safety verification notice cleanly', async () => {
    render(
      <MemoryRouter initialEntries={['/routes']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Simulated Route Planning — Safety Verification Notice')
      ).toBeInTheDocument();
    });
  });

  it('renders Delivery Tracking human-in-the-loop gate banner', async () => {
    render(
      <MemoryRouter initialEntries={['/deliveries']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Human-in-the-Loop Dispatch & Delivery Tracking')
      ).toBeInTheDocument();
    });
  });

  it('shows Sign-In panel in production Firestore mode and attaches Bearer token after login', async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (url, opts = {}) => {
      const target = String(url);
      if (target.includes('/api/health')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            status: 'ok',
            storageMode: 'firestore',
          }),
        };
      }
      if (target.includes('/api/auth/login')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              token: 'signed-admin-jwt',
              user: { id: 'adm-1', email: 'admin@reliefswarm.test', role: 'ADMIN' },
            },
          }),
        };
      }
      if (target.includes('/api/overview')) {
        const hasBearer = opts?.headers?.Authorization === 'Bearer signed-admin-jwt';
        return {
          ok: hasBearer,
          status: hasBearer ? 200 : 401,
          json: async () =>
            hasBearer
              ? createMockFetchResponse('/api/overview')
              : { success: false, error: { message: 'Authentication required.' } },
        };
      }
      return { ok: true, json: async () => createMockFetchResponse(target) };
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Command Center Sign In')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'admin@reliefswarm.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'StrongPassword!123' },
    });
    fireEvent.submit(screen.getByLabelText('Email Address').closest('form'));

    await waitFor(() => {
      expect(screen.getByText('ReliefSwarm AI Operations Dashboard')).toBeInTheDocument();
      expect(screen.getByText('ADMIN')).toBeInTheDocument();
    });
  });

  it('renders LoadingState and ErrorState reusable components', () => {
    render(
      <>
        <LoadingState label="Checking readiness..." />
        <ErrorState title="Connection Lost" message="API unreachable" />
      </>
    );

    expect(screen.getByText('Checking readiness...')).toBeInTheDocument();
    expect(screen.getByText('Connection Lost')).toBeInTheDocument();
    expect(screen.getByText('API unreachable')).toBeInTheDocument();
  });
});
