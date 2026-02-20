// prisma/seed.js
import "dotenv/config";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import pkg from "@prisma/client";
const { PrismaClient } = pkg;

import userData from "../src/data/users.json" with { type: "json" };
import categoryData from "../src/data/categories.json" with { type: "json" };
import eventData from "../src/data/events.json" with { type: "json" };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is required");
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter, log: ["warn", "error"] });

async function main() {
  const { users } = userData;
  const { categories } = categoryData;
  const { events } = eventData;

  // --- 0) OPTIONAL: make seeding idempotent / repeatable ---
  // If your DB already contains data and you want a clean reset each run:
  // await prisma.order?.deleteMany?.(); // if you have Order model
  await prisma.event.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();

  // --- 1) USERS FIRST ---
  // Your Prisma User model uses UUID for id, so we seed by unique username.
  for (const u of users) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: {
        // keep these if you want updates on re-seed
        password: u.password,
        name: u.name ?? null,
        image: u.image ?? null,
      },
      create: {
        username: u.username,
        password: u.password,
        name: u.name ?? null,
        image: u.image ?? null,
      },
    });
  }

  // Build lookup: old JSON user id ("1") -> username ("ignacio_doe")
  const userByOldId = Object.fromEntries(users.map((u) => [u.id, u.username]));

  // --- 2) CATEGORIES SECOND ---
  // Prisma Category id is UUID, so seed by unique name.
  for (const c of categories) {
    await prisma.category.upsert({
      where: { name: c.name },
      update: {},
      create: { name: c.name },
    });
  }

  // Build lookup: old JSON category id ("2") -> category name ("games")
  const categoryByOldId = Object.fromEntries(
    categories.map((c) => [c.id, c.name])
  );

  // --- 3) EVENTS LAST (with relations) ---
  for (const e of events) {
    const { id: _oldEventId, createdBy, categoryIds, ...eventFields } = e;

    await prisma.event.create({
      data: {
        ...eventFields,
        // Ensure DateTime values are valid (your JSON ISO strings are fine)
        startTime: new Date(e.startTime),
        endTime: new Date(e.endTime),

        // Connect creator by unique username (mapping from old id)
        createdBy: {
          connect: { username: userByOldId[createdBy] },
        },

        // Connect categories (many-to-many) by unique name
        categories: {
          connect: categoryIds.map((oldCatId) => ({
            name: categoryByOldId[oldCatId],
          })),
        },
      },
    });
  }

  console.log("🌱 Seed completed successfully.");
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error("❌ Seed failed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
