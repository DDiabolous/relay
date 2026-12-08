import { useMemo } from 'react';
import { CustomSelect } from './CustomSelect';

interface CommandSelectProps {
  options: string[];
  value: string;
  disabled: boolean;
  onChange: (command: string) => void;
}

export function CommandSelect({ options, ...props }: CommandSelectProps) {
  const items = useMemo(() => options.map(command => ({ value: command, label: command })), [options]);
  return <CustomSelect {...props} options={items} label="后置命令" placement="top"
    placeholder="选择后置命令" emptyText="暂无后置命令预设" />;
}
