export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  password: string; // hashed
  services?: string[];
}
