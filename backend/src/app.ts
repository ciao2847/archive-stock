import "reflect-metadata";
import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Module,
  ParseUUIDPipe,
  Query,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool } from "pg";

const sql = readFileSync(join(__dirname, "../summary.sql"), "utf8");
const taipei = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" });

@Controller("api/checkout")
class CheckoutController {
  constructor(
    @Inject("DB") private db: Pick<Pool, "query">,
    @Inject("KEY") private key: Buffer,
  ) {}
  @Get("summary")
  @Header("Cache-Control", "private, no-store")
  async summary(
    @Headers("authorization") authorization: string | undefined,
    @Query("ownerId") ownerId: unknown,
  ) {
    const token = Buffer.from(authorization ?? "");
    if (token.length !== this.key.length || !timingSafeEqual(token, this.key))
      throw new UnauthorizedException();
    const owner = await new ParseUUIDPipe().transform(ownerId as string, {
      type: "query",
    });
    try {
      const result = await this.db.query(sql, [
        owner,
        taipei.format(new Date()),
      ]);
      return result.rows[0].summary;
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@Module({})
class AppModule {}

export function createApp(db: Pick<Pool, "query">, key: string) {
  if (key.length < 32)
    throw new Error("INTERNAL_API_KEY must contain at least 32 characters");
  return NestFactory.create(
    {
      module: AppModule,
      controllers: [CheckoutController],
      providers: [
        { provide: "DB", useValue: db },
        { provide: "KEY", useValue: Buffer.from("Bearer " + key) },
      ],
    },
    { logger: ["error", "warn"] },
  );
}
