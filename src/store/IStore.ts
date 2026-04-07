export interface WindowState {
    previousCount: number;
    currentCount: number;
    windowStart: number;
}

export interface IStore {
    get(key: string): Promise<WindowState | null>;

    set(
        key: string,
        value: WindowState,
        ttl: number
    ): Promise<WindowState | null>;

    delete(key: string): Promise<void>;

    close(): Promise<void>;
}
