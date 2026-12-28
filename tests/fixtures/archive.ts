import CRC32 from 'crc-32'

// Raw ZIP headers allow deliberately invalid paths, modes and CRCs in validation tests.
export function archiveFixture(
  name: string,
  content: string,
  mode = 0x8000,
  wrongCrc = false,
): Buffer {
  const filename = Buffer.from(name)
  const data = Buffer.from(content)
  const crc = (CRC32.buf(data) >>> 0) + (wrongCrc ? 1 : 0)
  const header = Buffer.alloc(30)
  header.writeUInt32LE(0x04034b50)
  header.writeUInt16LE(20, 4)
  header.writeUInt32LE(crc >>> 0, 14)
  header.writeUInt32LE(data.length, 18)
  header.writeUInt32LE(data.length, 22)
  header.writeUInt16LE(filename.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50)
  central.writeUInt16LE(0x0314, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt32LE(crc >>> 0, 16)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(filename.length, 28)
  central.writeUInt32LE((mode << 16) >>> 0, 38)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(46 + filename.length, 12)
  end.writeUInt32LE(30 + filename.length + data.length, 16)
  return Buffer.concat([header, filename, data, central, filename, end])
}
