import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, Folder } from 'lucide-react';
import { REPO_FILES, RepoFile } from '../data/repoFiles';
import { triggerDownload } from '../utils/zipBuilder';

interface RepositoryViewProps {
  selectedPath: string;
  onSelectPath: (path: string) => void;
  onDownloadZip: () => void;
}

const FOLDER_ORDER: Array<{ key: RepoFile['folder']; label: string }> = [
  { key: 'rtl', label: 'rtl/' },
  { key: 'testbench', label: 'testbench/' },
  { key: 'simulation', label: 'simulation/' },
  { key: 'synthesis', label: 'synthesis/' },
  { key: 'docs', label: 'docs & waveforms/' },
  { key: 'root', label: 'root' },
];

const VERILOG_KW = /\b(module|endmodule|input|output|inout|wire|reg|parameter|localparam|integer|real|function|endfunction|task|endtask|always|initial|begin|end|if|else|case|endcase|default|for|while|repeat|fork|join|assign|generate|endgenerate|posedge|negedge|timescale|ifndef|define|endif)\b/g;

function renderVerilogLine(line: string) {
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const parts: React.ReactNode[] = [];
  let last = 0;
  VERILOG_KW.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = VERILOG_KW.exec(codePart)) !== null) {
    if (match.index > last) {
      parts.push(codePart.slice(last, match.index));
    }
    parts.push(
      <span key={match.index} className="text-[#2563EB] font-medium">
        {match[0]}
      </span>
    );
    last = match.index + match[0].length;
  }
  if (last < codePart.length) parts.push(codePart.slice(last));
  if (commentPart) {
    parts.push(
      <span key="cmt" className="text-slate-400 italic">
        {commentPart}
      </span>
    );
  }
  return parts.length > 0 ? parts : ' ';
}

export function RepositoryView({ selectedPath, onSelectPath, onDownloadZip }: RepositoryViewProps) {
  const [copied, setCopied] = useState(false);

  const activeFile = useMemo(
    () => REPO_FILES.find((f) => f.path === selectedPath) ?? REPO_FILES[0],
    [selectedPath]
  );

  const lines = useMemo(() => activeFile.content.replace(/\n$/, '').split('\n'), [activeFile.content]);

  const handleCopy = () => {
    navigator.clipboard.writeText(activeFile.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadFile = () => {
    const filename = activeFile.path.split('/').pop() ?? 'file.txt';
    triggerDownload(new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' }), filename);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">UART-CONTROLLER Repository</h1>
          <p className="text-sm text-slate-600 mt-1">
            {REPO_FILES.length} files · Strict Verilog-2001 RTL, self-checking testbenches, simulation & Yosys scripts, and technical docs.
          </p>
        </div>
        <button
          onClick={onDownloadZip}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Download Full Repo (.zip)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-6 items-start">
        {/* File Tree */}
        <nav className="bg-white border border-slate-200 rounded-md p-3 space-y-4">
          {FOLDER_ORDER.map((group) => {
            const items = REPO_FILES.filter((f) => f.folder === group.key);
            if (items.length === 0) return null;
            return (
              <div key={group.key} className="space-y-1">
                <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono text-slate-500">
                  <Folder className="w-3.5 h-3.5" />
                  {group.label}
                </div>
                {items.map((file) => {
                  const isActive = file.path === activeFile.path;
                  const shortName = file.path.split('/').pop();
                  return (
                    <button
                      key={file.path}
                      onClick={() => onSelectPath(file.path)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-mono rounded text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#EFF6FF] text-[#2563EB] font-medium'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {file.language === 'verilog' ? (
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      )}
                      <span className="truncate">{group.key === 'docs' ? file.path : shortName}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Source Viewer */}
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
            <div className="min-w-0">
              <div className="text-sm font-mono font-semibold text-slate-900 truncate">
                UART-CONTROLLER/{activeFile.path}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{activeFile.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-mono text-slate-500 tabular-nums hidden sm:inline">
                {lines.length} lines
              </span>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                onClick={handleDownloadFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </div>

          <div className="overflow-auto thin-scroll max-h-[680px]">
            <table className="w-full border-collapse font-mono text-xs leading-5">
              <tbody>
                {lines.map((line, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="select-none text-right text-slate-400 pr-4 pl-3 py-0 w-12 align-top tabular-nums border-r border-slate-100">
                      {i + 1}
                    </td>
                    <td className="pl-4 pr-4 py-0 whitespace-pre text-slate-800">
                      {activeFile.language === 'verilog' ? renderVerilogLine(line) : line || ' '}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
