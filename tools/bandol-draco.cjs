// Rebuild from the original glTF metadata and buffers with draco3d@1.5.9.
// The static host serves JSON, including a data URI for the compressed payload.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const draco = require('draco3d');

async function build() {
  const d = await draco.createEncoderModule();
  const decoder = await draco.createDecoderModule();
  for (const id of ['gilera_runner', 'vespa', 'padel_racket']) {
    const base = path.join(__dirname, '../site/bandol/assets/models', id, id);
    const doc = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
    const raw = Buffer.from(fs.readFileSync(base + '.bin.txt', 'utf8'), 'base64');
    const primitive = doc.meshes[0].primitives[0];
    assert.equal(doc.meshes.length, 1);
    assert.equal(doc.meshes[0].primitives.length, 1);
    function values(i, Type, component) {
      const a = doc.accessors[i], v = doc.bufferViews[a.bufferView];
      assert.equal(a.componentType, component);
      assert.ok(!v.byteStride && !a.sparse);
      return new Type(raw.buffer, raw.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), a.count * (Number(a.type.at(-1)) || 1));
    }
    const mesh = new d.Mesh(), builder = new d.MeshBuilder(), encoder = new d.Encoder();
    const attrs = {};
    for (const [name, index] of Object.entries(primitive.attributes)) {
      const a = doc.accessors[index];
      const kind = name.startsWith('TEXCOORD') ? d.TEX_COORD : d[name];
      attrs[name] = builder.AddFloatAttributeToMesh(mesh, kind, a.count, Number(a.type.at(-1)), values(index, Float32Array, 5126));
    }
    const indices = values(primitive.indices, Uint16Array, 5123);
    builder.AddFacesToMesh(mesh, indices.length / 3, new Uint32Array(indices));
    encoder.SetSpeedOptions(4, 5);
    encoder.SetAttributeQuantization(d.POSITION, 16);
    encoder.SetAttributeQuantization(d.NORMAL, 13);
    encoder.SetAttributeQuantization(d.TEX_COORD, 16);
    const result = new d.DracoInt8Array();
    const n = encoder.EncodeMeshToDracoBuffer(mesh, result);
    assert.ok(n > 0);
    const data = Buffer.alloc(n);
    for (let i = 0; i < n; i++) data[i] = result.GetValue(i);
    [mesh, builder, encoder, result].forEach(o => d.destroy(o));

    const verify = new decoder.Decoder(), source = new decoder.DecoderBuffer(), decoded = new decoder.Mesh();
    source.Init(new Int8Array(data), n);
    const status = verify.DecodeBufferToMesh(source, decoded);
    assert.ok(status.ok(), status.error_msg());
    assert.equal(decoded.num_faces() * 3, indices.length);
    for (const [name, i] of Object.entries(primitive.attributes)) {
      const attribute = verify.GetAttributeByUniqueId(decoded, attrs[name]);
      assert.equal(attribute.num_components(), Number(doc.accessors[i].type.at(-1)));
      doc.accessors[i].count = decoded.num_points();
    }
    [decoded, verify, source].forEach(o => decoder.destroy(o));
    for (const a of doc.accessors) { delete a.byteOffset; delete a.bufferView; }
    doc.bufferViews = [{ buffer: 0, byteLength: n }];
    doc.buffers = [{ byteLength: n, uri: 'data:application/octet-stream;base64,' + data.toString('base64') }];
    doc.extensionsUsed = doc.extensionsRequired = ['KHR_draco_mesh_compression'];
    primitive.extensions = { KHR_draco_mesh_compression: { bufferView: 0, attributes: attrs } };
    fs.writeFileSync(base + '.draco.json', JSON.stringify(doc) + '\n');
    console.log(id, raw.length, '→', n, 'bytes,', indices.length / 3, 'triangles');
  }
}
build().catch(error => { console.error(error); process.exitCode = 1; });
