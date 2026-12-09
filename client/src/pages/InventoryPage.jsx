import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Package, Plus } from 'lucide-react';
import {
  adjustInventoryItem,
  createInventoryItem,
  fetchInventory,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';

export default function InventoryPage() {
  const [inventory, setInventory] = useState([]);
  const [summary, setSummary] = useState({
    totalStock: 0,
    totalAvailable: 0,
    totalReserved: 0,
    byCategory: [],
  });
  const [shortageAlerts, setShortageAlerts] = useState([]);
  const [depots, setDepots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [newItem, setNewItem] = useState({
    itemName: '',
    category: 'food',
    quantityAvailable: 100,
    unit: 'boxes',
    depotId: 'depot-north',
    reorderThreshold: 50,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchInventory();
      setInventory(res.data || []);
      setSummary(
        res.summary || {
          totalStock: 0,
          totalAvailable: 0,
          totalReserved: 0,
          byCategory: [],
        }
      );
      setShortageAlerts(res.shortageAlerts || []);
      setDepots(res.depots || []);
    } catch (err) {
      setError(err.message || 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createInventoryItem(newItem);
      setNewItem({
        itemName: '',
        category: 'food',
        quantityAvailable: 100,
        unit: 'boxes',
        depotId: 'depot-north',
        reorderThreshold: 50,
      });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to add inventory item.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async (id, addQuantity) => {
    setBusy(true);
    setError(null);
    try {
      await adjustInventoryItem(id, { addQuantity });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to adjust inventory.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && inventory.length === 0) {
    return <LoadingState label="Loading warehouse inventory..." />;
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState title="Inventory Error" message={error} onRetry={loadData} />}

      {/* Canonical Backend Total Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-semibold text-slate-900">Unified Inventory Totals:</span>{' '}
            <span className="text-slate-600">
              Total Stock <strong>{summary.totalStock}</strong> − Reserved{' '}
              <strong>{summary.totalReserved}</strong> = Available{' '}
              <strong className="text-emerald-700">{summary.totalAvailable}</strong> units
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Single source of truth synchronized with Overview KPIs
          </span>
        </div>
      </section>

      {/* Category Totals from Backend Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(summary.byCategory || []).map((c) => (
          <div key={c.category} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {String(c.category).replace(/_/g, ' ')}
              </span>
              <Package className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{c.available}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {c.reserved} reserved · {c.totalStock} total
            </p>
          </div>
        ))}
      </section>

      {/* Shortage Alerts */}
      {shortageAlerts.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            Shortage Alerts ({shortageAlerts.length})
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {shortageAlerts.map((item) => (
              <li key={item.id}>
                <strong>{item.itemName}</strong> at {item.depotName}: only{' '}
                <strong>{item.quantityAvailable}</strong> {item.unit} available (threshold:{' '}
                {item.reorderThreshold}).
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Add Inventory SKU */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-900">Register New Supply Stock</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            required
            placeholder="Item name"
            aria-label="Item name"
            value={newItem.itemName}
            onChange={(e) => setNewItem({ ...newItem, itemName: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
          />
          <select
            aria-label="Category"
            value={newItem.category}
            onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="food">Food</option>
            <option value="water">Water</option>
            <option value="medicine">Medicine</option>
            <option value="emergency_kits">Emergency Kits</option>
            <option value="shelter">Shelter</option>
            <option value="power">Power</option>
          </select>
          <select
            aria-label="Depot"
            value={newItem.depotId}
            onChange={(e) => setNewItem({ ...newItem, depotId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            required
            aria-label="Initial quantity"
            value={newItem.quantityAvailable}
            onChange={(e) =>
              setNewItem({ ...newItem, quantityAvailable: Number(e.target.value) })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Add Stock
          </button>
        </form>
      </section>

      {/* Inventory Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Item</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Depot</th>
                <th className="px-4 py-3 font-medium">Total Stock</th>
                <th className="px-4 py-3 font-medium">Reserved</th>
                <th className="px-4 py-3 font-medium">Available</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inventory.map((item) => {
                const isLow = item.quantityAvailable <= item.reorderThreshold;
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{item.itemName}</td>
                    <td className="px-4 py-3 capitalize text-slate-600">
                      {String(item.category).replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.depotName}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {item.totalStock} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {item.quantityReserved} {item.unit}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {item.quantityAvailable} {item.unit}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={isLow ? 'high' : 'available'}
                        label={isLow ? 'Low Stock' : 'Healthy'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdjust(item.id, 50)}
                        className="rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        +50 Restock
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
