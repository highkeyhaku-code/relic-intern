/**
 * 保存先の切り替えポイント（ここだけ差し替えればOK）
 *   MVP     : localRepository（ブラウザ内保存）
 *   フェーズ2: supabaseRepository（クラウド保存・RLSで本人のみアクセス）
 */
import { localRepository } from "./local-repository";
import type { ProjectRepository } from "./types";

export const repository: ProjectRepository = localRepository;
export type { ProjectRepository };
