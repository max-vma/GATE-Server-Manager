declare module 'nat-upnp' {
  export interface Mapping {
    public: { port: number }
    private: { port: number; host: string }
    protocol: string
    description: string
    local: boolean
  }
  interface Client {
    portMapping(
      options: {
        public: number
        private: number
        protocol: string
        description: string
        ttl: number
      },
      callback: (error?: Error | null) => void,
    ): void
    portUnmapping(
      options: { public: number; protocol: string },
      callback: (error?: Error | null) => void,
    ): void
    getMappings(
      options: { local?: boolean },
      callback: (error: Error | null, mappings: Mapping[]) => void,
    ): void
    externalIp(callback: (error: Error | null, ip: string) => void): void
    close(): void
  }
  const natUpnp: { createClient: () => Client }

  export = natUpnp
}
