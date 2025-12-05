# DFS-X: High-Availability Distributed File Storage System

> **High-Availability Distributed File Storage Using Chunk-Based Partitioning, Multi-Replica Synchronization, and Automatic Fault Recovery on Kubernetes Cluster**

## 📋 Overview

DFS-X adalah sistem penyimpanan file terdistribusi yang dirancang untuk **high-availability** dan **fault-tolerance**. Sistem ini memecah file menjadi chunk-chunk kecil, mereplikasi setiap chunk ke multiple DataNode, dan secara otomatis melakukan recovery ketika node mengalami kegagalan.

### Key Features

| Feature                              | Description                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| 🔀 **Chunk-Based Partitioning**      | File dipecah menjadi chunk 1MB untuk penyimpanan dan retrieval yang efisien         |
| 🔄 **Multi-Replica Synchronization** | Setiap chunk disimpan di SEMUA DataNode online untuk redundansi maksimal            |
| 🛡️ **Automatic Fault Recovery**      | Sistem otomatis mendeteksi node yang mati dan re-replicate chunk ke node yang hidup |
| ⚡ **High-Availability Download**    | Download mencoba multiple node secara berurutan sampai berhasil                     |
| 🏗️ **Kubernetes Native**             | Deployment menggunakan StatefulSet untuk DataNode dengan persistent storage         |
| 🔌 **Auto Node Registration**        | DataNode otomatis register ke Master saat startup                                   |

---

## 🏛️ Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              KUBERNETES CLUSTER                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                           Namespace: dfs-x                              ││
│  │                                                                         ││
│  │  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐               ││
│  │  │   Client    │────▶│   Master    │────▶│  PostgreSQL │               ││
│  │  │  (External) │     │   Node      │     │  (Metadata) │               ││
│  │  └─────────────┘     └──────┬──────┘     └─────────────┘               ││
│  │                             │                                           ││
│  │              ┌──────────────┼──────────────┐                            ││
│  │              ▼              ▼              ▼                            ││
│  │       ┌───────────┐  ┌───────────┐  ┌───────────┐                      ││
│  │       │ DataNode-0│  │ DataNode-1│  │ DataNode-N│                      ││
│  │       │  (Chunk)  │  │  (Chunk)  │  │  (Chunk)  │                      ││
│  │       │   PVC-0   │  │   PVC-1   │  │   PVC-N   │                      ││
│  │       └───────────┘  └───────────┘  └───────────┘                      ││
│  │            StatefulSet: datanode (replicas: N)                          ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

### Components

| Component       | Description                                                     | Port |
| --------------- | --------------------------------------------------------------- | ---- |
| **Master Node** | Koordinasi upload/download, manage metadata, health check       | 5000 |
| **DataNode**    | Menyimpan chunk file di persistent storage                      | 4000 |
| **PostgreSQL**  | Database untuk metadata (files, chunks, chunk_locations, nodes) | 5432 |

### Database Schema

```sql
-- Tabel untuk metadata file
files (id, filename, total_chunks, status, created_at)

-- Tabel untuk informasi chunk
chunks (id, file_id, chunk_index, chunk_id)

-- Tabel untuk lokasi chunk di node mana saja
chunk_locations (id, chunk_id, node_id)

-- Tabel untuk registrasi DataNode
nodes (id, name, address, status)
```

---

## 🚀 Getting Started

### Prerequisites

- **WSL2** (Windows Subsystem for Linux)
- **Docker** (dengan WSL2 backend)
- **Minikube** (Kubernetes local cluster)
- **kubectl** (Kubernetes CLI)
- **Node.js 18+** (untuk development)

### Setup Instructions (Pertama Kali)

#### 1. Clone Repository

```bash
git clone <repository-url>
cd dfs-x
```

#### 2. Setup Minikube

```bash
# Start minikube dengan docker driver
minikube start --driver=docker

# Verifikasi
minikube status
kubectl get nodes
```

#### 3. Build Docker Images

```bash
# Set docker environment ke minikube (PENTING!)
eval $(minikube docker-env)

# Build images
docker build -t dfs-master:v2 -f docker/master.Dockerfile .
docker build -t dfs-datanode:v2 -f docker/datanode.Dockerfile .

# Verifikasi
docker images | grep dfs
```

#### 4. Deploy ke Kubernetes

```bash
# Create namespace
kubectl apply -f k8s/namespace.yaml

# Deploy PostgreSQL
kubectl apply -f k8s/postgres/

# Tunggu PostgreSQL ready
kubectl wait --for=condition=ready pod -l app=postgres -n dfs-x --timeout=120s

# Deploy Master Node
kubectl apply -f k8s/master/

# Tunggu Master ready
kubectl wait --for=condition=ready pod -l app=master -n dfs-x --timeout=120s

# Deploy DataNode (StatefulSet)
kubectl apply -f k8s/datanode/

# Verifikasi semua pods running
kubectl get pods -n dfs-x
```

**Expected Output:**

```
NAME                                   READY   STATUS    RESTARTS   AGE
datanode-0                             1/1     Running   0          1m
datanode-1                             1/1     Running   0          1m
master-deployment-xxx                  1/1     Running   0          1m
postgres-deployment-xxx                1/1     Running   0          1m
```

#### 5. Initialize Database (Hanya Sekali!)

> ⚠️ **Langkah ini hanya perlu dilakukan SEKALI saat pertama kali setup.**

```bash
# Get postgres pod name
POSTGRES_POD=$(kubectl get pods -n dfs-x -l app=postgres -o jsonpath="{.items[0].metadata.name}")

# Jalankan migrasi
kubectl exec -i -n dfs-x $POSTGRES_POD -- psql -U user -d dbname < src/master/db/migrations/001_init_schema.sql

# Verifikasi tabel sudah ada
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "\dt"
```

**Expected Output:**

```
              List of relations
 Schema |      Name       | Type  | Owner
--------+-----------------+-------+-------
 public | chunk_locations | table | user
 public | chunks          | table | user
 public | files           | table | user
 public | nodes           | table | user
(4 rows)
```

#### 6. Trigger Auto-Registration DataNode

> ℹ️ **DataNode akan auto-register ke Master saat startup.** Karena database baru dibuat setelah DataNode pertama kali start, kita perlu restart DataNode agar auto-register berjalan.

```bash
# Restart DataNode pods untuk trigger auto-register
kubectl delete pod datanode-0 datanode-1 -n dfs-x

# Tunggu pods ready kembali
kubectl wait --for=condition=ready pod -l app=datanode -n dfs-x --timeout=120s

# Verifikasi auto-register berhasil (cek logs)
kubectl logs datanode-0 -n dfs-x --tail=10
```

**Expected Log Output:**

```
Data Node server is running on port 4000
Node Name: datanode-0
Attempting to register with Master...
Successfully registered with Master as datanode-0
```

#### 7. Port Forward untuk Akses API

```bash
# Di terminal terpisah (biarkan jalan terus)
kubectl port-forward service/master-service 5000:5000 -n dfs-x
```

#### 8. Verifikasi Setup Berhasil

```bash
# Health check
curl http://localhost:5000/health

# List nodes (harus ada 2 nodes)
curl http://localhost:5000/nodes
```

**Expected Response:**

```json
[
  {
    "id": 1,
    "name": "datanode-0",
    "address": "datanode-0.datanode-service.dfs-x.svc.cluster.local:4000",
    "status": "ONLINE"
  },
  {
    "id": 2,
    "name": "datanode-1",
    "address": "datanode-1.datanode-service.dfs-x.svc.cluster.local:4000",
    "status": "ONLINE"
  }
]
```

---

## ▶️ Start Project (Penggunaan Selanjutnya)

Setelah pertama kali setup selesai, untuk menjalankan project lagi cukup:

```bash
# 1. Start minikube (jika belum jalan)
minikube start

# 2. Set docker env (jika perlu rebuild)
eval $(minikube docker-env)

# 3. Cek pods (harusnya auto-start)
kubectl get pods -n dfs-x

# 4. Port forward (di terminal terpisah)
kubectl port-forward service/master-service 5000:5000 -n dfs-x

# 5. Test
curl http://localhost:5000/health
curl http://localhost:5000/nodes
```

> 💡 **Tidak perlu apply k8s files, migrasi, atau restart DataNode lagi!** Semua data tetap ada di PVC.

---

## 📡 API Endpoints

### Master Node API

| Method | Endpoint               | Description                       |
| ------ | ---------------------- | --------------------------------- |
| `GET`  | `/health`              | Health check Master               |
| `POST` | `/files/upload`        | Upload file (multipart/form-data) |
| `GET`  | `/files/:id/download`  | Download file by ID               |
| `GET`  | `/nodes`               | List semua registered nodes       |
| `GET`  | `/nodes/health`        | Check health semua nodes          |
| `POST` | `/nodes/register`      | Register DataNode baru (internal) |
| `GET`  | `/cluster/health`      | Status kesehatan cluster          |
| `GET`  | `/cluster/replication` | Status replikasi semua file       |
| `POST` | `/cluster/repair`      | Trigger manual replication repair |

### DataNode API

| Method | Endpoint           | Description           |
| ------ | ------------------ | --------------------- |
| `GET`  | `/health`          | Health check DataNode |
| `POST` | `/chunks/store`    | Store chunk           |
| `GET`  | `/chunks/:chunkId` | Get chunk by ID       |

---

## 🧪 Testing Guide

### Test 1: Basic Upload & Download

```bash
# Buat file test
echo "Hello DFS-X! Testing distributed file storage." > /tmp/test.txt

# Upload file
curl -X POST http://localhost:5000/files/upload \
  -F "file=@/tmp/test.txt"
```

**Expected Response:**

```json
{
  "success": true,
  "fileId": 1,
  "filename": "test.txt",
  "size": 48,
  "totalChunks": 1,
  "status": "COMPLETED",
  "replication": {
    "nodesUsed": 2,
    "successfulReplications": 2,
    "failedReplications": 0
  }
}
```

```bash
# Download file (ganti 1 dengan fileId dari response)
curl http://localhost:5000/files/1/download
```

**Expected Output:** `Hello DFS-X! Testing distributed file storage.`

---

### Test 2: Multi-Replica Synchronization

Verifikasi chunk ter-replicate ke semua nodes:

```bash
# Get postgres pod name
POSTGRES_POD=$(kubectl get pods -n dfs-x -l app=postgres -o jsonpath="{.items[0].metadata.name}")

# Query chunk locations
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "
SELECT c.chunk_id, n.name as node_name, n.address
FROM chunks c
JOIN chunk_locations cl ON c.id = cl.chunk_id
JOIN nodes n ON cl.node_id = n.id
ORDER BY c.chunk_id, n.name;
"
```

**Expected:** Setiap chunk muncul dengan multiple node_name (replicated ke semua nodes).

---

### Test 3: High-Availability (Node Failure)

Simulasi kegagalan node dan pastikan download tetap berhasil:

```bash
# 1. Upload file baru
echo "Testing High Availability $(date)" > /tmp/test-ha.txt
curl -X POST http://localhost:5000/files/upload -F "file=@/tmp/test-ha.txt"
# Catat fileId dari response

# 2. Matikan salah satu DataNode
kubectl scale statefulset datanode --replicas=1 -n dfs-x

# 3. Verifikasi node mati
kubectl get pods -n dfs-x
# datanode-1 akan Terminating/hilang

# 4. Download file (HARUS TETAP BERHASIL!)
curl http://localhost:5000/files/<fileId>/download

# 5. Hidupkan kembali DataNode
kubectl scale statefulset datanode --replicas=2 -n dfs-x
```

---

### Test 4: Large File with Multiple Chunks

```bash
# Buat file besar (3MB = 3 chunks karena chunk size 1MB)
dd if=/dev/urandom of=/tmp/largefile.bin bs=1M count=3

# Upload
curl -X POST http://localhost:5000/files/upload -F "file=@/tmp/largefile.bin"

# Verifikasi chunks (ganti POSTGRES_POD jika belum di-set)
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "
SELECT f.filename, c.chunk_index, COUNT(cl.node_id) as replica_count
FROM files f
JOIN chunks c ON f.id = c.file_id
JOIN chunk_locations cl ON c.id = cl.chunk_id
GROUP BY f.filename, c.chunk_index
ORDER BY f.filename, c.chunk_index;
"
```

**Expected:** 3 chunks, masing-masing dengan replica_count = jumlah DataNode.

---

### Test 5: Cluster Health & Replication Status

```bash
# Cek health cluster
curl http://localhost:5000/cluster/health

# Cek status replikasi
curl http://localhost:5000/cluster/replication

# Manual repair (jika ada under-replicated chunks)
curl -X POST http://localhost:5000/cluster/repair
```

---

### Test 6: Automatic Fault Recovery

```bash
# 1. Matikan satu DataNode
kubectl scale statefulset datanode --replicas=1 -n dfs-x

# 2. Tunggu health check detect (30 detik)
sleep 35

# 3. Cek logs Master untuk fault recovery
kubectl logs -l app=master -n dfs-x --tail=50 | grep -i "recovery\|replicate\|offline"

# 4. Hidupkan kembali
kubectl scale statefulset datanode --replicas=2 -n dfs-x

# 5. Tunggu auto re-replication
sleep 35

# 6. Cek logs untuk re-replication
kubectl logs -l app=master -n dfs-x --tail=50
```

---

## 📁 Project Structure

```
dfs-x/
├── docker/
│   ├── master.Dockerfile      # Dockerfile untuk Master Node
│   ├── datanode.Dockerfile    # Dockerfile untuk DataNode
│   └── client.Dockerfile      # Dockerfile untuk Client
├── k8s/
│   ├── namespace.yaml         # Kubernetes namespace
│   ├── postgres/              # PostgreSQL deployment
│   │   ├── deployment.yaml
│   │   ├── service.yaml
│   │   ├── pvc.yaml
│   │   └── configmap.yaml
│   ├── master/                # Master Node deployment
│   │   ├── deployment.yaml
│   │   ├── service.yaml
│   │   └── pvc.yaml
│   └── datanode/              # DataNode StatefulSet
│       ├── deployment.yaml    # StatefulSet config
│       ├── service.yaml       # Headless service
│       └── pvc.yaml
├── src/
│   ├── master/                # Master Node source code
│   │   ├── app.ts             # Express app entry point
│   │   ├── controllers/
│   │   │   ├── fileController.ts   # Upload/Download logic
│   │   │   └── nodeController.ts   # Node management
│   │   ├── services/
│   │   │   ├── chunkService.ts     # Chunk splitting
│   │   │   ├── healthCheckService.ts # Health monitoring
│   │   │   └── replicationService.ts # Auto fault recovery
│   │   ├── db/
│   │   │   ├── connection.ts       # PostgreSQL connection
│   │   │   └── migrations/
│   │   │       └── 001_init_schema.sql
│   │   └── routes/
│   │       ├── fileRoutes.ts
│   │       └── nodeRoutes.ts
│   ├── datanode/              # DataNode source code
│   │   ├── app.ts             # Express app + auto-registration
│   │   ├── controllers/
│   │   │   └── chunkController.ts  # Chunk store/retrieve
│   │   └── services/
│   │       └── storageService.ts   # File system storage
│   └── client/                # Client application
├── scripts/                   # Test scripts
├── package.json
├── tsconfig.json
└── README.md
```

---

## ⚙️ Configuration

### Environment Variables

**Master Node:**

| Variable      | Default          | Description        |
| ------------- | ---------------- | ------------------ |
| `PORT`        | 5000             | Master server port |
| `DB_HOST`     | postgres-service | PostgreSQL host    |
| `DB_USER`     | user             | Database user      |
| `DB_PASSWORD` | password         | Database password  |
| `DB_NAME`     | dbname           | Database name      |

**DataNode:**

| Variable       | Default                    | Description                    |
| -------------- | -------------------------- | ------------------------------ |
| `PORT`         | 4000                       | DataNode server port           |
| `MASTER_URL`   | http://master-service:5000 | Master URL for registration    |
| `NODE_NAME`    | hostname                   | Unique node identifier         |
| `NODE_ADDRESS` | auto-generated             | Node address for communication |
| `STORAGE_PATH` | /data/chunks               | Chunk storage directory        |

---

## 📖 Kubectl Cheat Sheet

### Pods

```bash
kubectl get pods -n dfs-x              # List pods
kubectl get pods -A                    # Semua pods di semua namespace
kubectl get pods -n dfs-x -w           # Watch mode (live update)
kubectl describe pod <pod-name> -n dfs-x  # Detail pod
kubectl logs <pod-name> -n dfs-x       # Lihat logs
kubectl logs -f <pod-name> -n dfs-x    # Follow logs (live)
kubectl logs -l app=master -n dfs-x    # Logs by label
kubectl delete pod <pod-name> -n dfs-x # Restart pod (akan recreate)
```

### Services

```bash
kubectl get svc -n dfs-x               # List services
kubectl get svc -A                     # Semua services
kubectl describe svc <name> -n dfs-x   # Detail service
```

### Deployments & StatefulSets

```bash
kubectl get deployments -n dfs-x       # List deployments
kubectl get statefulset -n dfs-x       # List statefulsets
kubectl get deploy,sts -n dfs-x        # Keduanya sekaligus
kubectl rollout restart deploy <name> -n dfs-x  # Restart deployment
kubectl scale deploy <name> --replicas=0 -n dfs-x  # Scale down
kubectl scale sts <name> --replicas=2 -n dfs-x     # Scale statefulset
```

### All Resources

```bash
kubectl get all -n dfs-x               # Semua resource di namespace
```

### Port Forward

```bash
kubectl port-forward svc/master-service 5000:5000 -n dfs-x  # Forward service
kubectl port-forward pod/<pod-name> 5000:5000 -n dfs-x      # Forward pod
```

### Exec Into Pod

```bash
kubectl exec -it <pod-name> -n dfs-x -- sh    # Masuk ke pod
kubectl exec -it <pod-name> -n dfs-x -- bash  # Jika ada bash
```

---

## 🔧 Troubleshooting

### Pod CrashLoopBackOff

```bash
# Cek logs
kubectl logs <pod-name> -n dfs-x

# Describe pod untuk detail error
kubectl describe pod <pod-name> -n dfs-x
```

### Database Connection Failed

```bash
# Pastikan PostgreSQL running
kubectl get pods -n dfs-x -l app=postgres

# Cek service
kubectl get svc -n dfs-x

# Test koneksi dari Master pod
kubectl exec -it <master-pod> -n dfs-x -- sh -c "nc -zv postgres-service 5432"
```

### DataNode Not Registered (Auto-Register Failed)

```bash
# Cek logs DataNode
kubectl logs datanode-0 -n dfs-x --tail=30

# Jika ada "Failed to register", kemungkinan:
# 1. Database belum ready - jalankan migrasi dulu
# 2. Master belum ready - tunggu master running

# Restart DataNode untuk retry
kubectl delete pod datanode-0 datanode-1 -n dfs-x
```

### Upload Error "No available datanode"

```bash
# Cek apakah nodes terdaftar
curl http://localhost:5000/nodes

# Jika kosong, restart DataNode untuk trigger auto-register
kubectl delete pod datanode-0 datanode-1 -n dfs-x

# Tunggu dan cek lagi
sleep 30
curl http://localhost:5000/nodes
```

### Image Not Found (ErrImageNeverPull)

```bash
# Pastikan build di minikube docker environment
eval $(minikube docker-env)
docker build -t dfs-master:v2 -f docker/master.Dockerfile .
docker build -t dfs-datanode:v2 -f docker/datanode.Dockerfile .

# Verifikasi
docker images | grep dfs
```

---

## 📊 Monitoring

### View Logs

```bash
# Master logs
kubectl logs -f -l app=master -n dfs-x

# DataNode logs
kubectl logs -f datanode-0 -n dfs-x
kubectl logs -f datanode-1 -n dfs-x
```

### Database Queries

```bash
POSTGRES_POD=$(kubectl get pods -n dfs-x -l app=postgres -o jsonpath="{.items[0].metadata.name}")

# List all files
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "SELECT * FROM files;"

# List all chunks
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "SELECT * FROM chunks;"

# List all nodes
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "SELECT * FROM nodes;"

# Replication status per file
kubectl exec -it -n dfs-x $POSTGRES_POD -- psql -U user -d dbname -c "
SELECT f.filename, COUNT(DISTINCT c.id) as chunks, COUNT(cl.id) as total_replicas
FROM files f
LEFT JOIN chunks c ON f.id = c.file_id
LEFT JOIN chunk_locations cl ON c.id = cl.chunk_id
GROUP BY f.filename;
"
```

---

## 🛠️ Development

### Local Development (tanpa Kubernetes)

```bash
# Install dependencies
npm install

# Start PostgreSQL (docker)
docker run -d --name postgres \
  -e POSTGRES_USER=user \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=dbname \
  -p 5432:5432 \
  postgres:15

# Run migrations
psql -h localhost -U user -d dbname -f src/master/db/migrations/001_init_schema.sql

# Start Master (terminal 1)
npm run start:master

# Start DataNode (terminal 2)
npm run start:datanode
```

### Rebuild & Redeploy

```bash
# Set minikube docker env
eval $(minikube docker-env)

# Rebuild images
docker build -t dfs-master:v2 -f docker/master.Dockerfile .
docker build -t dfs-datanode:v2 -f docker/datanode.Dockerfile .

# Restart pods untuk gunakan image baru
kubectl rollout restart deployment master-deployment -n dfs-x
kubectl delete pod datanode-0 datanode-1 -n dfs-x

# Verifikasi
kubectl get pods -n dfs-x -w
```

---

## 🛑 Shutdown / Cleanup

### Stop Port Forward

```bash
# Tekan Ctrl+C di terminal yang menjalankan port-forward
# Atau kill process by port
kill $(lsof -t -i:5000) 2>/dev/null
```

### Scale Down (Matikan Pods, Data Tetap Ada)

```bash
# Matikan semua pods
kubectl scale statefulset datanode --replicas=0 -n dfs-x
kubectl scale deployment master-deployment --replicas=0 -n dfs-x
kubectl scale deployment postgres-deployment --replicas=0 -n dfs-x

# Verifikasi
kubectl get pods -n dfs-x
```

### Scale Up (Hidupkan Kembali)

```bash
# Hidupkan PostgreSQL dulu (penting!)
kubectl scale deployment postgres-deployment --replicas=1 -n dfs-x
sleep 15

# Hidupkan Master
kubectl scale deployment master-deployment --replicas=1 -n dfs-x
sleep 10

# Hidupkan DataNodes
kubectl scale statefulset datanode --replicas=2 -n dfs-x

# Verifikasi semua running
kubectl get pods -n dfs-x
```

### Delete All Resources (Data Tetap di PVC)

```bash
# Hapus semua deployment tapi keep PVC (data tetap ada)
kubectl delete statefulset datanode -n dfs-x
kubectl delete deployment master-deployment -n dfs-x
kubectl delete deployment postgres-deployment -n dfs-x
```

### Full Cleanup (Hapus Semua Termasuk Data)

```bash
# ⚠️ HATI-HATI: Semua data akan hilang!
kubectl delete namespace dfs-x
```

### Stop Minikube

```bash
# Stop cluster (bisa di-start lagi nanti)
minikube stop
```

### Delete Minikube (Full Reset)

```bash
# ⚠️ HATI-HATI: Semua akan hilang, harus setup dari awal!
minikube delete
```

---

## 📝 License

MIT License

---

## 👥 Contributors

- [Your Name]

---

## 📚 References

- [Kubernetes StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
- [Google File System Paper](https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf)
- [Hadoop HDFS Architecture](https://hadoop.apache.org/docs/current/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html)
