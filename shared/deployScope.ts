export interface DeployDirectory {
  path: string;
  ignorePatterns: string[];
}

export function validateDeployDirectories(value: unknown): DeployDirectory[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('部署目录格式无效');
  const directories: DeployDirectory[] = [];
  for (const entry of value) {
    if (typeof entry?.path !== 'string' || !Array.isArray(entry.ignorePatterns) ||
        !entry.ignorePatterns.every((rule: unknown) => typeof rule === 'string')) {
      throw new Error('部署目录格式无效');
    }
    const path = entry.path.trim().replace(/\/+$/, '');
    if (!isProjectRelativePath(path)) {
      throw new Error('部署目录必须是项目内的相对路径，例如 frontend/dist');
    }
    if (directories.some(item => path === item.path || path.startsWith(item.path + '/') || item.path.startsWith(path + '/'))) {
      throw new Error('部署目录不能重复或互相包含');
    }
    directories.push({ path, ignorePatterns: entry.ignorePatterns.map((rule: string) => rule.trim()).filter(Boolean) });
  }
  return directories;
}

export function isProjectRelativePath(path: string): boolean {
  return !/[\\\x00-\x1f\x7f]/.test(path) &&
    path.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}
