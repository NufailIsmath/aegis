import { DynamicModule, Module } from '@nestjs/common';
import { Pool } from 'pg';
import { GRAPH_STORE } from './graph-store.interface.js';
import { PostgresAgeGraphStore } from './postgres-age-graph-store.js';

export interface GraphStoreModuleOptions {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

@Module({})
export class GraphStoreModule {
  static forRoot(options: GraphStoreModuleOptions): DynamicModule {
    return {
      module: GraphStoreModule,
      providers: [
        {
          provide: GRAPH_STORE,
          useFactory: () => {
            const pool = new Pool(options);
            return new PostgresAgeGraphStore(pool);
          },
        },
      ],
      exports: [GRAPH_STORE],
    };
  }
}
