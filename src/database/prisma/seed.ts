/**
 * Idempotent seed for local development / demo.
 * Safe to re-run: users upserted by email; sample event upserted by slug.
 */
import { PrismaClient, UserRole, EventStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const PASSWORD = 'Password123!';

async function upsertUser(params: { email: string; name: string; role: UserRole }) {
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  return prisma.user.upsert({
    where: { email: params.email },
    update: {
      name: params.name,
      role: params.role,
      status: 'ACTIVE',
      passwordHash,
    },
    create: {
      email: params.email,
      name: params.name,
      role: params.role,
      status: 'ACTIVE',
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });
}

async function main() {
  const admin = await upsertUser({
    email: 'admin@example.com',
    name: 'Platform Admin',
    role: 'ADMIN',
  });

  const organizer = await upsertUser({
    email: 'organizer@example.com',
    name: 'Demo Organizer',
    role: 'ORGANIZER',
  });

  const attendee = await upsertUser({
    email: 'attendee@example.com',
    name: 'Demo Attendee',
    role: 'ATTENDEE',
  });

  const startsAt = new Date();
  startsAt.setDate(startsAt.getDate() + 30);
  startsAt.setHours(18, 0, 0, 0);

  const endsAt = new Date(startsAt);
  endsAt.setHours(22, 0, 0, 0);

  const event = await prisma.event.upsert({
    where: { slug: 'dhaka-music-festival-2027' },
    update: {
      title: 'Dhaka Music Festival 2027',
      category: 'festival',
      description:
        'A multi-genre outdoor music festival featuring local and international artists. Sample seeded event for development.',
      venue: 'Army Stadium',
      city: 'Dhaka',
      startsAt,
      endsAt,
      timezone: 'Asia/Dhaka',
      status: EventStatus.PUBLISHED,
      organizerId: organizer.id,
    },
    create: {
      title: 'Dhaka Music Festival 2027',
      slug: 'dhaka-music-festival-2027',
      category: 'festival',
      description:
        'A multi-genre outdoor music festival featuring local and international artists. Sample seeded event for development.',
      venue: 'Army Stadium',
      city: 'Dhaka',
      startsAt,
      endsAt,
      timezone: 'Asia/Dhaka',
      status: EventStatus.PUBLISHED,
      organizerId: organizer.id,
    },
  });

  const existingTypes = await prisma.ticketType.findMany({
    where: { eventId: event.id },
  });

  if (existingTypes.length === 0) {
    await prisma.ticketType.createMany({
      data: [
        {
          eventId: event.id,
          name: 'General Admission',
          description: 'Standing area access',
          priceAmount: 150000, // minor units ($15.00 if usd cents scale in demo)
          currency: 'usd',
          totalQuantity: 500,
          availableQuantity: 500,
          reservedQuantity: 0,
          soldQuantity: 0,
          isActive: true,
        },
        {
          eventId: event.id,
          name: 'VIP',
          description: 'VIP lounge + priority entry',
          priceAmount: 500000, // $50.00
          currency: 'usd',
          totalQuantity: 100,
          availableQuantity: 100,
          reservedQuantity: 0,
          soldQuantity: 0,
          isActive: true,
        },
      ],
    });
  }

  await prisma.event.upsert({
    where: { slug: 'private-workshop-draft' },
    update: {
      title: 'Private Workshop (Draft)',
      category: 'workshop',
      description: 'Draft event — not visible on public listing.',
      venue: 'Co-working Space',
      city: 'Dhaka',
      startsAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
      timezone: 'Asia/Dhaka',
      status: EventStatus.DRAFT,
      organizerId: organizer.id,
    },
    create: {
      title: 'Private Workshop (Draft)',
      slug: 'private-workshop-draft',
      category: 'workshop',
      description: 'Draft event — not visible on public listing.',
      venue: 'Co-working Space',
      city: 'Dhaka',
      startsAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
      timezone: 'Asia/Dhaka',
      status: EventStatus.DRAFT,
      organizerId: organizer.id,
    },
  });

  console.log('Seed complete (idempotent).');
  console.log({
    users: {
      admin: admin.email,
      organizer: organizer.email,
      attendee: attendee.email,
    },
    password: PASSWORD,
    publishedEvent: event.slug,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
