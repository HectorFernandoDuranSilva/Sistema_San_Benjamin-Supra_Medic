const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");

const prisma = new PrismaClient();

async function main() {
    const passwordHash = await bcrypt.hash("hector123", 10);
    const user = await prisma.user.upsert({
        where: { username: "hector" },
        update: {
            passwordHash,
            name: "Hector Fernando Duran Silva",
            active: true,
        },
        create: {
            username: "hector",
            passwordHash,
            name: "Hector Fernando Duran Silva",
            role: "ADMIN",
        },
    });
    const category = await prisma.category.upsert({
        where: { name: "General" },
        update: {},
        create: { name: "General", description: "Categoría inicial" },
    });
    const categories = {};
    for (const item of [
        ["Material de laboratorio", "Reactivos y materiales para laboratorio"],
        ["Equipos médicos", "Equipos e insumos médicos"],
        ["Bioseguridad", "Elementos de protección y seguridad"],
    ])
        categories[item[0]] = await prisma.category.upsert({
            where: { name: item[0] },
            update: { description: item[1] },
            create: { name: item[0], description: item[1] },
        });
    const products = [
        [
            "DEMO-001",
            "Producto de demostración",
            "Material de laboratorio",
            100,
            70,
            5,
        ],
        [
            "LAB-002",
            "Tubo de ensayo 15 ml",
            "Material de laboratorio",
            12.5,
            8,
            20,
        ],
        [
            "LAB-003",
            "Pipeta graduada 10 ml",
            "Material de laboratorio",
            18,
            11,
            10,
        ],
        ["MED-004", "Guantes de nitrilo caja x100", "Bioseguridad", 65, 45, 12],
        [
            "MED-005",
            "Mascarilla quirúrgica caja x50",
            "Bioseguridad",
            35,
            22,
            15,
        ],
        ["EQP-006", "Tensiómetro aneroide", "Equipos médicos", 280, 195, 4],
        ["EQP-007", "Oxímetro de pulso", "Equipos médicos", 190, 130, 4],
        [
            "LAB-008",
            "Gradilla para tubos",
            "Material de laboratorio",
            42,
            28,
            8,
        ],
    ];
    for (const [
        code,
        name,
        categoryName,
        salePrice,
        purchaseCost,
        minStock,
    ] of products)
        await prisma.product.upsert({
            where: { code },
            update: {
                name,
                salePrice,
                purchaseCost,
                minStock,
                categoryId: categories[categoryName].id,
                active: true,
            },
            create: {
                code,
                name,
                categoryId: categories[categoryName].id,
                salePrice,
                purchaseCost,
                minStock,
                stock: 25,
            },
        });
    await prisma.customer.upsert({
        where: { document: "DEMO-NIT-001" },
        update: { name: "Cliente de demostración", active: true },
        create: {
            name: "Cliente de demostración",
            document: "DEMO-NIT-001",
            phone: "70000000",
            address: "Cochabamba",
        },
    });
    await prisma.supplier.upsert({
        where: { document: "DEMO-NIT-002" },
        update: { name: "Proveedor de demostración", active: true },
        create: {
            name: "Proveedor de demostración",
            document: "DEMO-NIT-002",
            phone: "70000001",
            address: "Cochabamba",
        },
    });
    console.log(`Seed completado para ${user.username}`);
}

main().finally(() => prisma.$disconnect());
