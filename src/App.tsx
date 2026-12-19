import { useState } from 'react';
import { Download } from 'lucide-react';
import { OverviewView } from './components/OverviewView';
import { SimulatorView } from './components/SimulatorView';
import { VerificationView } from './components/VerificationView';
import { TimingView } from './components/TimingView';
import { RepositoryView } from './components/RepositoryView';
import { REPO_FILES } from './data/repoFiles';
import { buildZipBlob, triggerDownload } from './utils/zipBuilder';

type Tab = 'overview' | 'simulator' | 'verification' | 'timing' | 'repository';

const NAV_ITEMS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'simulator', label: 'Simulator' },
  { id: 'verification', label: 'Verification' },
  { id: 'timing', label: 'Timing' },
  { id: 'repository', label: 'Repository' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [selectedRepoFile, setSelectedRepoFile] = useState<string>('rtl/uart_top.v');

  const handleNavigate = (tab: Tab, file?: string) => {
    if (file) setSelectedRepoFile(file);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadZip = () => {
    const entries = REPO_FILES.map((f) => ({
      path: `UART-CONTROLLER/${f.path}`,
      content: f.content,
    }));
    const blob = buildZipBlob(entries);
    triggerDownload(blob, 'UART-CONTROLLER.zip');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            onClick={() => handleNavigate('overview')}
            className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            UART Controller
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[#2563EB] text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Repo
          </button>
        </div>

        {/* Compact mobile nav row */}
        <nav
          className="md:hidden flex items-center gap-1 px-4 pb-2 overflow-x-auto thin-scroll border-t border-slate-100"
          aria-label="Mobile navigation"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-8">
        {activeTab === 'overview' && <OverviewView onNavigate={handleNavigate} />}
        {activeTab === 'simulator' && <SimulatorView />}
        {activeTab === 'verification' && <VerificationView />}
        {activeTab === 'timing' && <TimingView />}
        {activeTab === 'repository' && (
          <RepositoryView
            selectedPath={selectedRepoFile}
            onSelectPath={setSelectedRepoFile}
            onDownloadZip={handleDownloadZip}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>UART-CONTROLLER · Synthesizable Verilog-2001 · MIT License</span>
          <button
            onClick={() => handleNavigate('repository', 'README.md')}
            className="hover:text-slate-800 transition-colors cursor-pointer"
          >
            View README.md
          </button>
        </div>
      </footer>
    </div>
  );
}
