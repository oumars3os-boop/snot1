import { registerPlugin } from "@capacitor/core";

interface AdminProgramsPlugin {
  open(): Promise<{ changed: boolean }>;
}

export const AdminPrograms = registerPlugin<AdminProgramsPlugin>("AdminPrograms");
