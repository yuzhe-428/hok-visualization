import type { MetaData, ProfileData, RelationData } from './domain/model.ts';
import portraits from './hero-portraits.json';

export interface DashboardData {
  meta: MetaData;
  relations: RelationData;
  profiles: ProfileData;
}

let embeddedAssets: Record<string, string> | undefined;

export function localAsset(path: string) {
  if (!embeddedAssets) {
    const inline = document.getElementById('hok-embedded-assets')?.textContent;
    embeddedAssets = inline ? JSON.parse(inline) : {};
  }
  return embeddedAssets?.[path] ?? new URL(import.meta.env.BASE_URL + path, document.baseURI).href;
}

const portraitFiles: Record<number, string> = portraits;
export function heroPortrait(id: number) {
  return localAsset('art/heroes/' + portraitFiles[id]);
}

async function read<T>(file: string): Promise<T> {
  const response = await fetch(localAsset('data/' + file + '.json'));
  if (!response.ok) throw new Error('本地数据文件 ' + file + '.json 加载失败');
  return response.json();
}

async function readDashboardFiles(): Promise<DashboardData> {
  const [meta, relations, profiles] = await Promise.all([
    read<MetaData>('meta'), read<RelationData>('relations'), read<ProfileData>('profiles'),
  ]);
  return { meta, relations, profiles };
}

export async function loadData(): Promise<DashboardData> {
  const inline = document.getElementById('hok-embedded-data')?.textContent;
  const data = inline ? JSON.parse(inline) as DashboardData : await readDashboardFiles();
  if (data.meta.schemaVersion !== 1 || !data.meta.heroes.length) throw new Error('数据版本和项目不匹配');
  return data;
}
