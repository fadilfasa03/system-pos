import { useState, useEffect } from 'react';
import { 
  Database, 
  Trash2, 
  RefreshCw, 
  Play, 
  AlertTriangle, 
  Activity, 
  ShieldAlert, 
  CheckCircle,
  FileText,
  Clock
} from 'lucide-react';
import { getStorageAdapter } from '../utils/storageEngine';
import { flushMutationQueue } from '../utils/syncEngine';

export default function QueueInspector({ userRole = 'Kasir/Front Desk' }: { userRole?: string }) {
  const [activeQueue, setActiveQueue] = useState<any[]>([]);
  const [quarantined, setQuarantined] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [syncState, setSyncState] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'active' | 'quarantine' | 'metrics'>('active');
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    try {
      const db = await getStorageAdapter();
      
      const [rawQueue, rawQuarantined, rawMetrics, rawState] = await Promise.all([
        db.getAll('OFFLINE_MUTATION_QUEUE').catch(() => []),
        db.getAll('QUARANTINED_MUTATIONS').catch(() => []),
        db.get('SYNC_ENGINE_STATE', 'sync_metrics_histogram').catch(() => null),
        db.get('SYNC_ENGINE_STATE', 'state').catch(() => null)
      ]);

      const sortedQueue = [...rawQueue].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      setActiveQueue(sortedQueue);
      setQuarantined(rawQuarantined);
      setMetrics(rawMetrics || {
        total_sync_attempts: 0,
        successful_syncs: 0,
        '0-200ms': 0,
        '200-500ms': 0,
        '500-1000ms': 0,
        '1000-5000ms': 0,
        '>5000ms': 0
      });
      setSyncState(rawState);
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Failed to load stores:', err);
    }
  };

  useEffect(() => {
    loadData();

    window.addEventListener('pos-queue-updated', loadData);
    window.addEventListener('fsrms-sync-complete', loadData);
    window.addEventListener('fsrms-observability-event', loadData);

    return () => {
      window.removeEventListener('pos-queue-updated', loadData);
      window.removeEventListener('fsrms-sync-complete', loadData);
      window.removeEventListener('fsrms-observability-event', loadData);
    };
  }, []);

  const handleForceSync = async () => {
    setLoading(true);
    try {
      await flushMutationQueue();
      await loadData();
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Force sync failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteActive = async (id: string) => {
    try {
      const db = await getStorageAdapter();
      const tx = db.transaction(['OFFLINE_MUTATION_QUEUE'], 'readwrite');
      await tx.objectStore('OFFLINE_MUTATION_QUEUE').delete(id);
      await tx.done;
      
      window.dispatchEvent(new CustomEvent('pos-queue-updated'));
      await loadData();
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Failed to delete queue item:', err);
    }
  };

  const handleDeleteQuarantined = async (queueId: string) => {
    try {
      const db = await getStorageAdapter();
      const tx = db.transaction(['QUARANTINED_MUTATIONS'], 'readwrite');
      await tx.objectStore('QUARANTINED_MUTATIONS').delete(queueId);
      await tx.done;
      await loadData();
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Failed to delete quarantined item:', err);
    }
  };

  const handleRetryQuarantined = async (item: any) => {
    try {
      const db = await getStorageAdapter();
      const tx = db.transaction(['OFFLINE_MUTATION_QUEUE', 'QUARANTINED_MUTATIONS'], 'readwrite');
      const queueStore = tx.objectStore('OFFLINE_MUTATION_QUEUE');
      const quarantineStore = tx.objectStore('QUARANTINED_MUTATIONS');

      await queueStore.put({
        id: item.queueId,
        encrypted: item.encrypted || false,
        payload: item.payload,
        type: item.type,
        correlationId: item.correlationId || crypto.randomUUID(),
        retryCount: 0,
        created_at: new Date().toISOString()
      });

      await quarantineStore.delete(item.queueId);
      await tx.done;

      window.dispatchEvent(new CustomEvent('pos-queue-updated'));
      await loadData();
      
      flushMutationQueue();
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Failed to retry quarantined item:', err);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('Are you sure you want to clear the entire queue and quarantined database? This cannot be undone.')) {
      return;
    }
    try {
      const db = await getStorageAdapter();
      const tx = db.transaction(['OFFLINE_MUTATION_QUEUE', 'QUARANTINED_MUTATIONS'], 'readwrite');
      
      const qStore = tx.objectStore('OFFLINE_MUTATION_QUEUE');
      const items = await qStore.getAll();
      for (const item of items) {
        await qStore.delete(item.id);
      }

      const quarantineStore = tx.objectStore('QUARANTINED_MUTATIONS');
      const quarantinedItems = await quarantineStore.getAll();
      for (const item of quarantinedItems) {
        await quarantineStore.delete(item.queueId);
      }
      
      await tx.done;
      window.dispatchEvent(new CustomEvent('pos-queue-updated'));
      await loadData();
    } catch (err) {
      console.error('[QUEUE-INSPECTOR] Failed to clear stores:', err);
    }
  };

  const getPercent = (value: number, total: number) => {
    if (!total || total === 0) return 0;
    return Math.round((value / total) * 100);
  };

  return (
    <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden flex flex-col font-sans">
      {/* Header */}
      <div className="bg-[#FAF5EE] border-b border-[#DFCEB8] px-5 sm:px-6 py-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] flex-shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#141414] uppercase tracking-wider">Queue Inspector</h3>
            <p className="text-sm text-[#6E5A4B] font-normal mt-0.5">Offline-first sync buffer controls and latency diagnostics.</p>
          </div>
        </div>
        
        {userRole === 'Owner/Manager' && (
          <div className="flex flex-wrap gap-2">
            {syncState?.frozen && (
              <span className="bg-red-50 text-red-700 border border-red-200 px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 animate-pulse">
                <ShieldAlert className="w-4 h-4" />
                Engine Frozen
              </span>
            )}
            <button
              type="button"
              onClick={handleForceSync}
              disabled={loading || activeQueue.length === 0}
              className={`min-h-[44px] px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37] hover:bg-[#583C29] disabled:opacity-45 transition-all rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer shadow-premium-sm`}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Force Sync
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#DFCEB8] bg-[#FAF5EE] px-4 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`min-h-[48px] px-4 py-3 text-sm font-bold cursor-pointer border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'active' 
              ? 'border-[#6F4E37] text-[#6F4E37]' 
              : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
          }`}
        >
          <Database className="w-4 h-4" />
          Active Buffer
          <span className={`text-xs px-2 py-0.5 rounded-md font-bold ${
            activeQueue.length > 0 ? 'bg-[#6F4E37] text-[#FCF9F4]' : 'bg-[#F5EDE2] text-[#6E5A4B]'
          }`}>
            {activeQueue.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('quarantine')}
          className={`min-h-[48px] px-4 py-3 text-sm font-bold cursor-pointer border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'quarantine' 
              ? 'border-[#6F4E37] text-[#6F4E37]' 
              : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          DLQ Quarantine
          <span className={`text-xs px-2 py-0.5 rounded-md font-bold ${
            quarantined.length > 0 ? 'bg-red-600 text-white animate-pulse' : 'bg-[#F5EDE2] text-[#6E5A4B]'
          }`}>
            {quarantined.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('metrics')}
          className={`min-h-[48px] px-4 py-3 text-sm font-bold cursor-pointer border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'metrics' 
              ? 'border-[#6F4E37] text-[#6F4E37]' 
              : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
          }`}
        >
          <Activity className="w-4 h-4" />
          Telemetry Latency
        </button>
      </div>

      {/* Content */}
      <div className="p-5 sm:p-6 min-h-[220px] bg-[#FCF9F4]">
        {/* Active Tab */}
        {activeTab === 'active' && (
          <div className="space-y-4">
            {activeQueue.length > 0 ? (
              <div className="border border-[#DFCEB8] rounded-xl overflow-x-auto overflow-y-auto max-h-80 shadow-premium-sm">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B] font-bold uppercase tracking-wider text-xs">
                      <th className="p-3.5">Type</th>
                      <th className="p-3.5">ID / Queue ID</th>
                      <th className="p-3.5">Retries</th>
                      <th className="p-3.5">Correlation ID</th>
                      <th className="p-3.5">Timestamp</th>
                      {userRole === 'Owner/Manager' && <th className="p-3.5 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFCEB8]/60 text-[#4A3B31] font-semibold">
                    {activeQueue.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAF5EE] transition-colors">
                        <td className="p-3.5 whitespace-nowrap">
                          <span className="bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] px-2.5 py-1 rounded-md text-xs font-bold uppercase font-mono">
                            {item.type}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6E5A4B] whitespace-nowrap">{item.id.substring(0, 8)}...</td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                            item.retryCount > 0 
                              ? 'bg-amber-50 text-amber-800 border-amber-200' 
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}>
                            {item.retryCount || 0} / 5
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6E5A4B] whitespace-nowrap">{item.correlationId || 'N/A'}</td>
                        <td className="p-3.5 text-xs text-[#6E5A4B] whitespace-nowrap">{new Date(item.created_at || Date.now()).toLocaleTimeString()}</td>
                        {userRole === 'Owner/Manager' && (
                          <td className="p-3.5 text-right">
                            <button
                              type="button"
                              aria-label="Hapus item antrean"
                              onClick={() => handleDeleteActive(item.id)}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#7A6758] hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                              title="Drop mutation"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-12 bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-2xl">
                <CheckCircle className="w-9 h-9 text-emerald-600 mx-auto mb-2" />
                <h4 className="text-base font-bold text-[#141414] uppercase tracking-wider">Sync Queue Empty</h4>
                <p className="text-base text-[#6E5A4B] font-normal mt-1">All mutations have been synchronized successfully.</p>
              </div>
            )}
          </div>
        )}

        {/* Quarantine Tab */}
        {activeTab === 'quarantine' && (
          <div className="space-y-4">
            {quarantined.length > 0 ? (
              <div className="space-y-3.5 max-h-80 overflow-y-auto">
                {quarantined.map((item) => (
                  <div key={item.queueId} className="border border-red-200 bg-red-50/70 rounded-xl p-4 text-sm flex flex-col sm:flex-row justify-between items-start gap-4">
                    <div className="space-y-2 flex-grow min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="bg-red-100 text-red-700 border border-red-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase font-mono">
                          {item.type}
                        </span>
                        <span className="text-xs font-bold text-[#141414] font-mono">
                          QueueID: {item.queueId.substring(0, 8)}...
                        </span>
                        <span className="text-xs font-bold bg-[#FCF9F4] text-[#4A3B31] px-2 py-0.5 rounded-md border border-[#DFCEB8] font-mono">
                          CorrelID: {item.correlationId || 'N/A'}
                        </span>
                      </div>
                      
                      <div className="text-xs font-bold text-red-700 font-mono bg-[#FCF9F4] border border-red-200 p-3 rounded-xl whitespace-pre-wrap max-w-full overflow-x-auto shadow-premium-sm">
                        <span className="font-bold block text-red-600 uppercase text-xs mb-1">Incident Trace Log:</span>
                        {item.errorLog || item.incident_metadata?.error || 'Unknown Non-Transient Sync error'}
                      </div>
                      
                      <div className="text-xs text-[#6E5A4B] flex flex-wrap gap-4 font-semibold">
                        <span>Quarantined At: {new Date(item.quarantinedAt).toLocaleString()}</span>
                        <span>Total Retry Attempts: {item.retryCount}</span>
                      </div>
                    </div>

                    {userRole === 'Owner/Manager' ? (
                      <div className="flex gap-2 w-full sm:w-auto flex-row sm:flex-col justify-end flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRetryQuarantined(item)}
                          className="min-h-[44px] bg-[#FCF9F4] hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-700 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 flex-1 sm:flex-initial cursor-pointer transition-all shadow-premium-sm"
                          title="Reset retry count and append back to Active queue"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Re-Queue
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuarantined(item.queueId)}
                          className="min-h-[44px] bg-[#FCF9F4] hover:bg-red-600 hover:text-white border border-red-300 text-red-700 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 flex-1 sm:flex-initial cursor-pointer transition-all shadow-premium-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Discard
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end text-right w-full sm:w-auto flex-shrink-0">
                        <span className="text-xs text-[#7A6758] font-semibold italic">Hanya Owner yang dapat re-queue/discard</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-2xl">
                <CheckCircle className="w-9 h-9 text-emerald-600 mx-auto mb-2" />
                <h4 className="text-base font-bold text-[#141414] uppercase tracking-wider">DLQ Healthy &amp; Clear</h4>
                <p className="text-base text-[#6E5A4B] font-normal mt-1">No transactions have been quarantined. Zero non-transient mutations.</p>
              </div>
            )}
          </div>
        )}

        {/* Metrics Tab */}
        {activeTab === 'metrics' && (
          <div className="space-y-6">
            {/* Counts */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-4 text-center shadow-premium-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">Sync Attempts</span>
                <p className="text-xl font-bold text-[#141414] mt-1 font-mono">{metrics?.total_sync_attempts || 0}</p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center shadow-premium-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Successful Syncs</span>
                <p className="text-xl font-bold text-emerald-700 mt-1 font-mono">{metrics?.successful_syncs || 0}</p>
              </div>
              <div className="bg-[#F5EDE2] border border-[#DFCEB8] rounded-xl p-4 text-center shadow-premium-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-[#6F4E37]">Sync Success Rate</span>
                <p className="text-xl font-bold text-[#141414] mt-1 font-mono">
                  {getPercent(metrics?.successful_syncs, metrics?.total_sync_attempts)}%
                </p>
              </div>
            </div>

            {/* Latency distribution */}
            <div className="space-y-4">
              <h4 className="text-sm font-bold text-[#141414] uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#6F4E37]" />
                Latency Distribution Histogram
              </h4>
              
              <div className="space-y-3">
                {[
                  { label: '0-200 ms (Optimized)', key: '0-200ms', color: 'bg-emerald-600' },
                  { label: '200-500 ms (Normal)', key: '200-500ms', color: 'bg-emerald-500' },
                  { label: '500-1000 ms (Degraded)', key: '500-1000ms', color: 'bg-amber-500' },
                  { label: '1000-5000 ms (Poor)', key: '1000-5000ms', color: 'bg-orange-500' },
                  { label: '>5000 ms (Timeout risk)', key: '>5000ms', color: 'bg-red-600' }
                ].map((bucket) => {
                  const count = metrics?.[bucket.key] || 0;
                  const total = (metrics?.['0-200ms'] || 0) + (metrics?.['200-500ms'] || 0) + (metrics?.['500-1000ms'] || 0) + (metrics?.['1000-5000ms'] || 0) + (metrics?.['>5000ms'] || 0);
                  const percent = getPercent(count, total);
                  
                  return (
                    <div key={bucket.key} className="space-y-1">
                      <div className="flex justify-between text-sm font-semibold text-[#4A3B31]">
                        <span>{bucket.label}</span>
                        <span className="font-mono text-sm">{count} ({percent}%)</span>
                      </div>
                      <div className="w-full bg-[#EFE3D3] border border-[#DFCEB8] h-2.5 rounded-full overflow-hidden">
                        <div 
                          className={`${bucket.color} h-full transition-all duration-500`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Danger Zone */}
      {userRole === 'Owner/Manager' && (
        <div className="border-t border-red-200 bg-red-50/60 px-5 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-red-700 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                Danger Zone
              </p>
              <p className="text-sm text-red-700/85 font-medium leading-relaxed">
                Permanently deletes the entire active queue and quarantined store. This action cannot be undone.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearAll}
              className="flex-shrink-0 min-h-[44px] px-4 py-2 bg-[#FCF9F4] text-red-700 border border-red-300 hover:bg-red-600 hover:text-white transition-all rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-premium-sm"
            >
              <Trash2 className="w-4 h-4" />
              Clear Inspector
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
