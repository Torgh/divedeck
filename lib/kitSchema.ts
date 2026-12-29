import { CERT_LEVEL_IDS, type CertLevel } from "./certs";
import { z } from "zod";
import { GEAR_KINDS, type KitChange, WATERS } from "./kit";

/** Checks a kit change from the app or the agent; the ranges are checked by updateKit. */
const num = z.number().nullable().optional();
const text = z.string().max(200).nullable().optional();
const size = z.string().max(20).nullable().optional();
const water = z.enum(WATERS as [string, ...string[]]);

export const kitChangeSchema = z.object({
  diver: z.object({ massKg: num, heightCm: num, bodyFatPercent: num, name: z.string().max(100).nullable().optional(), divesBefore: z.number().int().min(0).max(100000).nullable().optional(), suitSize: size, bcdSize: size, shoeSize: size, finSize: size }).optional(),
  items: z
    .array(
      z.object({
        id: z.string().max(60).optional(),
        name: z.string().max(100).optional(),
        kind: z.enum(GEAR_KINDS as [string, ...string[]]).optional(),
        brand: text,
        notes: z.string().max(1000).nullable().optional(),
        buoyancyKg: num,
        weightKg: num,
        suitType: z.enum(["wetsuit", "semidry", "drysuit"]).nullable().optional(),
        thicknessMm: num,
        thicknessLimbsMm: num,
        undergarment: text,
        size: z.string().max(20).nullable().optional(),
        ageYears: num,
        material: z.enum(["steel", "aluminium", "carbon"]).nullable().optional(),
        volumeL: num,
        workingPressureBar: num,
        emptyBuoyancyKg: num,
        plate: z.enum(["steel", "aluminium", "none"]).nullable().optional(),
        lastService: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        serviceMonths: z.number().int().min(1).max(120).nullable().optional(),
        rented: z.boolean().nullable().optional(),
      }),
    )
    .max(100)
    .optional(),
  sets: z
    .array(
      z.object({
        id: z.string().max(60).optional(),
        name: z.string().max(100).optional(),
        items: z.array(z.string().max(100)).max(50).optional(),
        ballastKg: num,
        water: water.nullable().optional(),
        notes: z.string().max(1000).nullable().optional(),
        forNewDives: z.literal(true).nullable().optional(),
      }),
    )
    .max(50)
    .optional(),
  sites: z
    .array(z.object({ name: z.string().max(200), water: water.nullable(), density: num }))
    .max(200)
    .optional(),
  sitePositions: z
    .array(z.object({ name: z.string().max(200), lat: z.number().min(-90).max(90).nullable(), lng: z.number().min(-180).max(180).nullable().optional() }))
    .max(500)
    .optional(),
  certs: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        level: z.enum(CERT_LEVEL_IDS as [CertLevel, ...CertLevel[]]),
        agency: z.string().max(60).optional(),
        number: z.string().max(60).optional(),
        date: z.string().max(10).optional(),
        maxDepthM: z.number().min(1).max(200).optional(),
        name: z.string().max(100).optional(),
      }),
    )
    .max(50)
    .optional(),
  remove: z.object({ items: z.array(z.string().max(100)).optional(), sets: z.array(z.string().max(100)).optional() }).optional(),
  wishes: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        name: z.string().max(200),
        location: z.string().max(200).optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        maxDepthM: z.number().min(1).max(200).optional(),
        minDives: z.number().int().min(0).max(10000).optional(),
        level: z.enum(CERT_LEVEL_IDS as [CertLevel, ...CertLevel[]]).optional(),
        notes: z.string().max(1000).optional(),
        source: z.string().max(500).optional(),
        tripId: z.string().max(64).optional(),
      }),
    )
    .max(200)
    .optional(),
  documents: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        kind: z.enum(["medical", "insurance", "nitroxCard", "other"]),
        name: z.string().max(100).optional(),
        number: z.string().max(80).optional(),
        phone: z.string().max(40).optional(),
        expires: z.string().max(10).optional(),
      }),
    )
    .max(30)
    .optional(),
});

export const parseKitChange = (body: unknown): KitChange => kitChangeSchema.parse(body) as KitChange;
