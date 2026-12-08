import { Plus, Trash2 } from 'lucide-react';
import type { DeployDirectory } from '../../shared/deployScope';

interface Props {
  directories: DeployDirectory[] | null;
  onChange: (directories: DeployDirectory[] | null) => void;
}

export function DeployDirectoriesEditor({ directories, onChange }: Props) {
  const addDirectory = () => onChange([...(directories ?? []), { path: '', ignorePatterns: [] }]);
  const updateDirectory = (index: number, changes: Partial<DeployDirectory>) => {
    onChange((directories ?? []).map((directory, i) => i === index ? { ...directory, ...changes } : directory));
  };

  return (
    <section className="space-y-3 border-b border-zinc-800 pb-4" aria-labelledby="deploy-scope-heading">
      <h3 id="deploy-scope-heading" className="settings-section-title">部署范围</h3>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={directories !== null}
          onChange={event => event.target.checked ? addDirectory() : onChange(null)} />
        <span>仅部署指定目录</span>
      </label>
      <p className="text-xs text-zinc-400">
        {directories
          ? '填写相对于项目根目录的路径。服务器端保留同样的目录结构，未列出的目录不参与同步。'
          : '扫描整个项目目录，并应用下方的全局排除规则。'}
      </p>
      {directories && (
        <div className="space-y-3">
          {directories.map((directory, index) => (
            <div key={index} className="space-y-2 rounded border border-zinc-800 p-3">
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1">
                  <span className="project-field-label">目录路径</span>
                  <input className="project-input project-path" value={directory.path}
                    placeholder={index === 0 ? 'backend' : 'frontend/dist'}
                    onChange={event => updateDirectory(index, { path: event.target.value })} />
                </label>
                <button type="button" aria-label="移除此目录" title="移除此目录"
                  className="toolbar-icon-button mb-0.5"
                  onClick={() => onChange(directories.filter((_, i) => index !== i))}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <label className="block">
                <span className="project-field-label">此目录的排除规则（每行一条，可留空）</span>
                <textarea className="project-input project-textarea project-path" rows={2}
                  value={directory.ignorePatterns.join('\n')}
                  placeholder={'.venv/\n.env\nstorage/'}
                  onChange={event => updateDirectory(index, { ignorePatterns: event.target.value.split('\n') })} />
              </label>
            </div>
          ))}
          <button type="button" onClick={addDirectory} className="project-action inline-flex items-center gap-1.5 rounded border border-zinc-800">
            <Plus className="h-4 w-4" aria-hidden="true" /> 添加部署目录
          </button>
        </div>
      )}
    </section>
  );
}
