import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Internal threat-intel catalog (plan §9 S2) - one row per flagged
 * entity/address. Real heuristic scoring, typology classification, and
 * external feed ingestion (OFAC/Chainabuse/ScamSniffer) are Phase 7; this
 * MVP stub proves the catalog + `entity.flagged` event wiring end to end.
 */
@Entity('threat_flag')
export class FlagEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('simple-array')
  addresses!: string[];

  @Column('simple-array')
  chainIds!: string[];

  @Column()
  typology!: string;

  @Column('float')
  confidence!: number;

  @Column()
  source!: string;

  @Column('simple-array', { default: '' })
  evidenceRefs!: string[];

  @CreateDateColumn()
  flaggedAt!: Date;
}
