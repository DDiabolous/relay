import { useMemo } from 'react';
import type { ProjectFolder } from '../../shared/projectFolders';
import { CustomSelect, type SelectOption } from './CustomSelect';

interface ProjectFolderFieldProps {
  folders: ProjectFolder[];
  value: string | null;
  onChange: (value: string | null) => void;
}

export function ProjectFolderField({ folders, value, onChange }: ProjectFolderFieldProps) {
  const options = useMemo(() => {
    const items: SelectOption[] = [{ value: '', label: '项目列表根目录' }];
    const children = new Map<string | null, ProjectFolder[]>();
    for (const folder of folders) {
      const siblings = children.get(folder.parentId) ?? [];
      siblings.push(folder);
      children.set(folder.parentId, siblings);
    }
    function addChildren(parentId: string | null, path: string) {
      for (const folder of children.get(parentId) ?? []) {
        const label = path ? `${path} / ${folder.name}` : folder.name;
        items.push({ value: folder.id, label });
        addChildren(folder.id, label);
      }
    }
    addChildren(null, '');
    return items;
  }, [folders]);

  return (
    <div>
      <span className="project-field-label">项目目录</span>
      <CustomSelect
        label="项目目录"
        value={value ?? ''}
        options={options}
        onChange={id => onChange(id || null)}
      />
    </div>
  );
}
