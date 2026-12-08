export interface ProjectFolder {
  id: string;
  name: string;
  parentId: string | null;
}

export const PROJECT_FOLDER_NAME_MAX_LENGTH = 64;

export interface ProjectPlacement {
  folderId: string | null;
  relativeTo?: { projectId: string; side: 'before' | 'after' };
}
