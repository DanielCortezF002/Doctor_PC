import {
  getSupabaseConfig,
  validateConfig
} from "./supabase.ts";

export type DoctorRole =
  | "doctor_pc_admin"
  | "doctor_pc_customer";

export type AuthUser = {
  id: string;
  email: string;
  role: DoctorRole;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
};

export type AuthResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      code: string;
      error: string;
    };

class AuthError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(error: unknown): AuthResult<never> {
  if (error instanceof AuthError) {
    return {
      success: false,
      code: error.code,
      error: error.message
    };
  }

  return {
    success: false,
    code: "AUTH_UNAVAILABLE",
    error: "No fue posible conectar con autenticacion."
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AuthError(
      "INVALID_RESPONSE",
      "Respuesta de autenticacion invalida."
    );
  }

  return value as Record<string, unknown>;
}

function parseUser(value: unknown): AuthUser {
  const user = object(value);

  if (
    typeof user.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id) ||
    typeof user.email !== "string" ||
    !user.email ||
    user.is_anonymous === true
  ) {
    throw new AuthError(
      "INVALID_USER",
      "Identidad de usuario invalida."
    );
  }

  const metadata =
    user.app_metadata &&
    typeof user.app_metadata === "object"
      ? user.app_metadata as Record<string, unknown>
      : {};

  return {
    id: user.id,
    email: user.email,
    role: metadata.role === "doctor_pc_admin"
      ? "doctor_pc_admin"
      : "doctor_pc_customer"
  };
}

async function authRequest(
  path: string,
  method: "GET" | "POST",
  body: Record<string, unknown> | undefined,
  token: string | undefined,
  request: typeof fetch
): Promise<unknown> {
  const config = getSupabaseConfig();
  validateConfig(config);

  const headers: Record<string, string> = {
    apikey: config.key,
    Accept: "application/json",
    "Content-Type": "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await request(
    `${config.url.replace(/\/$/, "")}/auth/v1/${path}`,
    {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw new AuthError(
        "RATE_LIMIT",
        "Demasiados intentos. Intenta mas tarde."
      );
    }

    if ([400, 401, 403, 422].includes(response.status)) {
      throw new AuthError(
        "AUTH_REJECTED",
        "Credenciales o solicitud de autenticacion rechazadas."
      );
    }

    throw new AuthError(
      "AUTH_UNAVAILABLE",
      "Servicio de autenticacion no disponible."
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

async function verifyUser(
  token: string,
  request: typeof fetch
): Promise<AuthUser> {
  const response = await authRequest(
    "user",
    "GET",
    undefined,
    token,
    request
  );

  return parseUser(response);
}

async function parseSession(
  value: unknown,
  request: typeof fetch
): Promise<AuthSession> {
  const session = object(value);

  if (
    typeof session.access_token !== "string" ||
    !session.access_token ||
    typeof session.refresh_token !== "string" ||
    !session.refresh_token ||
    typeof session.expires_in !== "number" ||
    !Number.isSafeInteger(session.expires_in) ||
    session.expires_in <= 0
  ) {
    throw new AuthError(
      "INVALID_SESSION",
      "Sesion de autenticacion invalida."
    );
  }

  const user = await verifyUser(
    session.access_token,
    request
  );

  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000)
      + session.expires_in,
    user
  };
}

export async function signIn(
  email: string,
  password: string,
  request: typeof fetch = fetch
): Promise<AuthResult<AuthSession>> {
  try {
    if (!email.trim() || !password) {
      throw new AuthError(
        "FIELDS_REQUIRED",
        "Correo y contrasena obligatorios."
      );
    }

    const response = await authRequest(
      "token?grant_type=password",
      "POST",
      { email: email.trim(), password },
      undefined,
      request
    );

    return {
      success: true,
      data: await parseSession(response, request)
    };
  } catch (error) {
    return fail(error);
  }
}

export async function signUp(
  email: string,
  password: string,
  request: typeof fetch = fetch
): Promise<AuthResult<{
  session: AuthSession | null;
  confirmationRequired: boolean;
}>> {
  try {
    if (!email.trim() || password.length < 8) {
      throw new AuthError(
        "FIELDS_INVALID",
        "Correo y contrasena de al menos 8 caracteres."
      );
    }

    const response = object(await authRequest(
      "signup",
      "POST",
      { email: email.trim(), password },
      undefined,
      request
    ));

    if (!response.access_token) {
      return {
        success: true,
        data: {
          session: null,
          confirmationRequired: true
        }
      };
    }

    return {
      success: true,
      data: {
        session: await parseSession(response, request),
        confirmationRequired: false
      }
    };
  } catch (error) {
    return fail(error);
  }
}

export async function refreshSession(
  refreshToken: string,
  request: typeof fetch = fetch
): Promise<AuthResult<AuthSession>> {
  try {
    if (!refreshToken) {
      throw new AuthError(
        "SESSION_REQUIRED",
        "No existe una sesion para renovar."
      );
    }

    const response = await authRequest(
      "token?grant_type=refresh_token",
      "POST",
      { refresh_token: refreshToken },
      undefined,
      request
    );

    return {
      success: true,
      data: await parseSession(response, request)
    };
  } catch (error) {
    return fail(error);
  }
}

export async function getAuthenticatedUser(
  accessToken: string,
  request: typeof fetch = fetch
): Promise<AuthResult<AuthUser>> {
  try {
    if (!accessToken) {
      throw new AuthError(
        "SESSION_REQUIRED",
        "Autenticacion requerida."
      );
    }

    return {
      success: true,
      data: await verifyUser(accessToken, request)
    };
  } catch (error) {
    return fail(error);
  }
}

export async function signOut(
  accessToken: string,
  request: typeof fetch = fetch
): Promise<AuthResult<void>> {
  try {
    if (!accessToken) {
      throw new AuthError(
        "SESSION_REQUIRED",
        "Autenticacion requerida."
      );
    }

    await authRequest(
      "logout?scope=local",
      "POST",
      undefined,
      accessToken,
      request
    );

    return { success: true, data: undefined };
  } catch (error) {
    return fail(error);
  }
}