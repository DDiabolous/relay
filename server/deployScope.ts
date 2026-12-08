import fs from 'node:fs';
import path from 'node:path';
import ignore from 'ignore';
import { isProjectRelativePath } from '../shared/deployScope';
import type { ProjectConfig } from './store';

export function createDeployScope(project: ProjectConfig) {
  const global = ignore().add(project.ignorePatterns || []);
  const directories = (project.deployDirectories || []).map(directory => ({
    ...directory,
    matcher: ignore().add(directory.ignorePatterns),
  }));

  function allows(relativePath: string, directory = false): boolean {
    if (!isProjectRelativePath(relativePath)) return false;
    const candidate = directory ? relativePath + '/' : relativePath;
    if (global.ignores(candidate)) return false;
    if (!directories.length) return true;
    for (const root of directories) {
      if (directory && (root.path === relativePath || root.path.startsWith(candidate))) return true;
      if (candidate.startsWith(root.path + '/')) {
        return !root.matcher.ignores(candidate.slice(root.path.length + 1));
      }
    }
    return false;
  }

  function assertSourcesExist() {
    for (const directory of directories) {
      let source = project.localPath;
      for (const segment of directory.path.split('/')) {
        source = path.join(source, segment);
        if (!fs.lstatSync(source, { throwIfNoEntry: false })?.isDirectory()) {
          throw new Error(`部署目录不存在或不是普通目录：${directory.path}`);
        }
      }
      if (!allows(directory.path, true)) {
        throw new Error(`部署目录被全局排除规则拦截：${directory.path}`);
      }
    }
  }

  return { allows, assertSourcesExist, roots: directories.map(directory => directory.path) };
}
