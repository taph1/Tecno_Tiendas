const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 4000;

// Ruta correcta al archivo 'ventas.json' en la carpeta 'data'
const ventasFilePath = path.join(__dirname, 'data', 'ventas.json');

// Middleware para servir archivos estáticos desde la carpeta 'public'
app.use(express.static(path.join(__dirname, 'public')));

// Middleware para manejar respuestas JSON
app.use(express.json());

// Leer es público, pero crear, modificar o borrar necesita la contraseña de la
// variable de entorno ADMIN_PASSWORD (usuario: admin).
// Si la variable no existe, la API es de solo lectura.
const iguales = (a, b) => {
  const hash = (texto) => crypto.createHash('sha256').update(texto).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};

app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    return res.status(403).json({ error: 'Modo demostración: la API es de solo lectura.' });
  }

  const [tipo, credenciales = ''] = (req.headers.authorization || '').split(' ');
  const recibido = Buffer.from(credenciales, 'base64').toString();
  if (tipo !== 'Basic' || !iguales(recibido, `admin:${password}`)) {
    res.set('WWW-Authenticate', 'Basic realm="Tecno Tiendas", charset="UTF-8"');
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  next();
});

// Helper function para leer datos del archivo
const readData = () => {
  try {
    const data = fs.readFileSync(ventasFilePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error("Error al leer el archivo:", error);
    return null;
  }
};

// Helper function para escribir datos al archivo
const writeData = (data) => {
  try {
    fs.writeFileSync(ventasFilePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error("Error al escribir el archivo:", error);
    return false;
  }
};

// Helper function para generar IDs únicos
const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
};

// ============================================
// BACKWARD COMPATIBILITY - Old /api endpoint
// ============================================

// GET /api - Listar todos los clientes ordenados por apellido (backward compatibility)
app.get('/api', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const clientesOrdenados = clientes.sort((a, b) => 
    a.apellido_cliente.localeCompare(b.apellido_cliente)
  );
  res.json(clientesOrdenados);
});

// GET /api/tienda/:ciudad - Compras por tienda (backward compatibility)
app.get('/api/tienda/:ciudad', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const comprasTienda = clientes.filter(cliente => 
    cliente.tienda.toLowerCase() === req.params.ciudad.toLowerCase()
  );
  
  if (comprasTienda.length === 0) {
    return res.status(404).json({ message: 'No se encontraron compras en esta tienda.' });
  }
  
  res.json(comprasTienda);
});

// GET /api/apellido_nombre/:apellido/:nombre - Cliente por apellido y nombre (backward compatibility)
app.get('/api/apellido_nombre/:apellido/:nombre', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const clientesEncontrados = clientes.filter(cliente =>
    cliente.apellido_cliente.toLowerCase() === req.params.apellido.toLowerCase() &&
    cliente.nombre_cliente.toLowerCase() === req.params.nombre.toLowerCase()
  );
  
  if (clientesEncontrados.length === 0) {
    return res.status(404).json({ message: 'Cliente no encontrado.' });
  }
  
  res.json(clientesEncontrados);
});

// GET /api/apellido/:apellido?nombre=... - Cliente por apellido e inicial del nombre (backward compatibility)
app.get('/api/apellido/:apellido', (req, res) => {
  const nombreInicial = req.query.nombre;

  if (!nombreInicial) {
    return res.status(400).json({ message: 'Falta el parámetro nombre' });
  }

  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const clientesEncontrados = clientes.filter(cliente =>
    cliente.apellido_cliente.toLowerCase() === req.params.apellido.toLowerCase() &&
    cliente.nombre_cliente.toLowerCase().startsWith(nombreInicial.toLowerCase())
  );
  
  res.json(clientesEncontrados);
});

// GET /api/marca/:marca - Productos por marca (backward compatibility)
app.get('/api/marca/:marca', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const productosMarca = clientes.flatMap(cliente =>
    (cliente.compras || []).filter(compra => 
      compra.marca.toLowerCase() === req.params.marca.toLowerCase()
    )
  );
  
  if (productosMarca.length === 0) {
    return res.status(404).json({ message: 'No se encontraron productos de esta marca.' });
  }
  
  res.json(productosMarca);
});

// ============================================
// CLIENTES RESOURCE
// ============================================

// GET /api/clientes - Listar todos los clientes (con filtros opcionales)
app.get('/api/clientes', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  let filtered = [...clientes];

  // Filtros opcionales por query parameters
  if (req.query.apellido) {
    filtered = filtered.filter(c => 
      c.apellido_cliente.toLowerCase().includes(req.query.apellido.toLowerCase())
    );
  }

  if (req.query.nombre) {
    filtered = filtered.filter(c => 
      c.nombre_cliente.toLowerCase().includes(req.query.nombre.toLowerCase())
    );
  }

  if (req.query.tienda) {
    filtered = filtered.filter(c => 
      c.tienda.toLowerCase() === req.query.tienda.toLowerCase()
    );
  }

  // Ordenamiento opcional
  const sortBy = req.query.sort || 'apellido';
  if (sortBy === 'apellido') {
    filtered.sort((a, b) => a.apellido_cliente.localeCompare(b.apellido_cliente));
  } else if (sortBy === 'nombre') {
    filtered.sort((a, b) => a.nombre_cliente.localeCompare(b.nombre_cliente));
  }

  res.json(filtered);
});

// GET /api/clientes/:id - Obtener un cliente específico
app.get('/api/clientes/:id', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const cliente = clientes.find(c => c.id === req.params.id);
  if (!cliente) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  res.json(cliente);
});

// POST /api/clientes - Crear un nuevo cliente
app.post('/api/clientes', (req, res) => {
  const { nombre_cliente, apellido_cliente, tienda, compras } = req.body;

  // Validación
  if (!nombre_cliente || !apellido_cliente || !tienda) {
    return res.status(400).json({ 
      error: 'Faltan campos requeridos: nombre_cliente, apellido_cliente, tienda' 
    });
  }

  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const nuevoCliente = {
    id: generateId(),
    nombre_cliente,
    apellido_cliente,
    tienda,
    compras: compras || []
  };

  clientes.push(nuevoCliente);

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo guardar el cliente.' });
  }

  res.status(201).json(nuevoCliente);
});

// PUT /api/clientes/:id - Actualizar un cliente
app.put('/api/clientes/:id', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const index = clientes.findIndex(c => c.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  // Actualizar solo los campos proporcionados
  const clienteActualizado = {
    ...clientes[index],
    ...req.body,
    id: clientes[index].id // Mantener el ID original
  };

  clientes[index] = clienteActualizado;

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo actualizar el cliente.' });
  }

  res.json(clienteActualizado);
});

// DELETE /api/clientes/:id - Eliminar un cliente
app.delete('/api/clientes/:id', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const index = clientes.findIndex(c => c.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  const clienteEliminado = clientes.splice(index, 1)[0];

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo eliminar el cliente.' });
  }

  res.json({ message: 'Cliente eliminado correctamente.', cliente: clienteEliminado });
});

// ============================================
// COMPRAS RESOURCE (nested under clientes)
// ============================================

// GET /api/clientes/:id/compras - Obtener todas las compras de un cliente
app.get('/api/clientes/:id/compras', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const cliente = clientes.find(c => c.id === req.params.id);
  if (!cliente) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  res.json(cliente.compras || []);
});

// POST /api/clientes/:id/compras - Agregar una compra a un cliente
app.post('/api/clientes/:id/compras', (req, res) => {
  const { tipo, nombre_producto, precio, marca } = req.body;

  // Validación
  if (!tipo || !nombre_producto || precio === undefined || !marca) {
    return res.status(400).json({ 
      error: 'Faltan campos requeridos: tipo, nombre_producto, precio, marca' 
    });
  }

  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const cliente = clientes.find(c => c.id === req.params.id);
  if (!cliente) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  const nuevaCompra = {
    id: generateId(),
    tipo,
    nombre_producto,
    precio: Number(precio),
    marca
  };

  if (!cliente.compras) {
    cliente.compras = [];
  }

  cliente.compras.push(nuevaCompra);

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo guardar la compra.' });
  }

  res.status(201).json(nuevaCompra);
});

// PUT /api/clientes/:id/compras/:compraId - Actualizar una compra
app.put('/api/clientes/:id/compras/:compraId', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const cliente = clientes.find(c => c.id === req.params.id);
  if (!cliente) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  if (!cliente.compras) {
    return res.status(404).json({ error: 'El cliente no tiene compras.' });
  }

  const compraIndex = cliente.compras.findIndex(c => c.id === req.params.compraId);
  if (compraIndex === -1) {
    return res.status(404).json({ error: 'Compra no encontrada.' });
  }

  const compraActualizada = {
    ...cliente.compras[compraIndex],
    ...req.body,
    id: cliente.compras[compraIndex].id // Mantener el ID original
  };

  cliente.compras[compraIndex] = compraActualizada;

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo actualizar la compra.' });
  }

  res.json(compraActualizada);
});

// DELETE /api/clientes/:id/compras/:compraId - Eliminar una compra
app.delete('/api/clientes/:id/compras/:compraId', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const cliente = clientes.find(c => c.id === req.params.id);
  if (!cliente) {
    return res.status(404).json({ error: 'Cliente no encontrado.' });
  }

  if (!cliente.compras) {
    return res.status(404).json({ error: 'El cliente no tiene compras.' });
  }

  const compraIndex = cliente.compras.findIndex(c => c.id === req.params.compraId);
  if (compraIndex === -1) {
    return res.status(404).json({ error: 'Compra no encontrada.' });
  }

  const compraEliminada = cliente.compras.splice(compraIndex, 1)[0];

  if (!writeData(clientes)) {
    return res.status(500).json({ error: 'No se pudo eliminar la compra.' });
  }

  res.json({ message: 'Compra eliminada correctamente.', compra: compraEliminada });
});

// ============================================
// PRODUCTOS RESOURCE
// ============================================

// GET /api/productos - Listar todos los productos (con filtros opcionales)
app.get('/api/productos', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  // Extraer todos los productos de todas las compras
  let productos = [];
  clientes.forEach(cliente => {
    if (cliente.compras) {
      cliente.compras.forEach(compra => {
        productos.push({
          ...compra,
          cliente_id: cliente.id,
          cliente_nombre: `${cliente.nombre_cliente} ${cliente.apellido_cliente}`,
          tienda: cliente.tienda
        });
      });
    }
  });

  // Filtros opcionales
  if (req.query.marca) {
    productos = productos.filter(p => 
      p.marca.toLowerCase() === req.query.marca.toLowerCase()
    );
  }

  if (req.query.tipo) {
    productos = productos.filter(p => 
      p.tipo.toLowerCase() === req.query.tipo.toLowerCase()
    );
  }

  if (req.query.tienda) {
    productos = productos.filter(p => 
      p.tienda.toLowerCase() === req.query.tienda.toLowerCase()
    );
  }

  // Filtro por precio mínimo
  if (req.query.precio_min) {
    productos = productos.filter(p => p.precio >= Number(req.query.precio_min));
  }

  // Filtro por precio máximo
  if (req.query.precio_max) {
    productos = productos.filter(p => p.precio <= Number(req.query.precio_max));
  }

  res.json(productos);
});

// ============================================
// TIENDAS RESOURCE
// ============================================

// GET /api/tiendas - Listar todas las tiendas
app.get('/api/tiendas', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  // Obtener tiendas únicas
  const tiendas = [...new Set(clientes.map(c => c.tienda))].map(tienda => {
    const clientesEnTienda = clientes.filter(c => c.tienda === tienda);
    const totalCompras = clientesEnTienda.reduce((sum, c) => sum + (c.compras?.length || 0), 0);
    const totalVentas = clientesEnTienda.reduce((sum, c) => {
      return sum + (c.compras?.reduce((s, compra) => s + (compra.precio || 0), 0) || 0);
    }, 0);

    return {
      nombre: tienda,
      total_clientes: clientesEnTienda.length,
      total_compras: totalCompras,
      total_ventas: totalVentas
    };
  });

  res.json(tiendas);
});

// GET /api/tiendas/:nombre - Obtener información de una tienda específica
app.get('/api/tiendas/:nombre', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const clientesEnTienda = clientes.filter(c => 
    c.tienda.toLowerCase() === req.params.nombre.toLowerCase()
  );

  if (clientesEnTienda.length === 0) {
    return res.status(404).json({ error: 'Tienda no encontrada.' });
  }

  const totalCompras = clientesEnTienda.reduce((sum, c) => sum + (c.compras?.length || 0), 0);
  const totalVentas = clientesEnTienda.reduce((sum, c) => {
    return sum + (c.compras?.reduce((s, compra) => s + (compra.precio || 0), 0) || 0);
  }, 0);

  res.json({
    nombre: req.params.nombre,
    clientes: clientesEnTienda,
    estadisticas: {
      total_clientes: clientesEnTienda.length,
      total_compras: totalCompras,
      total_ventas: totalVentas
    }
  });
});

// ============================================
// MARCAS RESOURCE
// ============================================

// GET /api/marcas - Listar todas las marcas
app.get('/api/marcas', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  // Obtener marcas únicas con estadísticas
  const marcasMap = {};
  clientes.forEach(cliente => {
    if (cliente.compras) {
      cliente.compras.forEach(compra => {
        const marca = compra.marca;
        if (!marcasMap[marca]) {
          marcasMap[marca] = {
            nombre: marca,
            total_productos: 0,
            productos: []
          };
        }
        marcasMap[marca].total_productos++;
        if (!marcasMap[marca].productos.find(p => p.nombre === compra.nombre_producto)) {
          marcasMap[marca].productos.push({
            nombre: compra.nombre_producto,
            tipo: compra.tipo,
            precio: compra.precio
          });
        }
      });
    }
  });

  res.json(Object.values(marcasMap));
});

// GET /api/marcas/:nombre - Obtener productos de una marca específica
app.get('/api/marcas/:nombre', (req, res) => {
  const clientes = readData();
  if (!clientes) {
    return res.status(500).json({ error: 'No se pudo cargar los datos.' });
  }

  const productos = [];
  clientes.forEach(cliente => {
    if (cliente.compras) {
      cliente.compras.forEach(compra => {
        if (compra.marca.toLowerCase() === req.params.nombre.toLowerCase()) {
          productos.push({
            ...compra,
            cliente_id: cliente.id,
            cliente_nombre: `${cliente.nombre_cliente} ${cliente.apellido_cliente}`,
            tienda: cliente.tienda
          });
        }
      });
    }
  });

  if (productos.length === 0) {
    return res.status(404).json({ error: 'No se encontraron productos de esta marca.' });
  }

  res.json(productos);
});

// ============================================
// ERROR HANDLING MIDDLEWARE
// ============================================

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});

// Inicia el servidor
app.listen(port, () => {
  console.log(`Servidor REST API levantado en http://localhost:${port}`);
  console.log(`\nEndpoints disponibles:`);
  console.log(`  GET    /api/clientes`);
  console.log(`  GET    /api/clientes/:id`);
  console.log(`  POST   /api/clientes`);
  console.log(`  PUT    /api/clientes/:id`);
  console.log(`  DELETE /api/clientes/:id`);
  console.log(`  GET    /api/clientes/:id/compras`);
  console.log(`  POST   /api/clientes/:id/compras`);
  console.log(`  PUT    /api/clientes/:id/compras/:compraId`);
  console.log(`  DELETE /api/clientes/:id/compras/:compraId`);
  console.log(`  GET    /api/productos`);
  console.log(`  GET    /api/tiendas`);
  console.log(`  GET    /api/tiendas/:nombre`);
  console.log(`  GET    /api/marcas`);
  console.log(`  GET    /api/marcas/:nombre`);
});
