import mongoose from "mongoose";

let connectionAttempt: Promise<typeof mongoose> | undefined;

export function connectDatabase(uri: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }

  connectionAttempt ??= mongoose.connect(uri).catch((error: unknown) => {
    connectionAttempt = undefined;
    throw error;
  });

  return connectionAttempt;
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function disconnectDatabase(): Promise<void> {
  connectionAttempt = undefined;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
