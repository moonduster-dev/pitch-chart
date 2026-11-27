'use client';

import { useState, useEffect } from 'react';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  where,
  Timestamp,
  QueryConstraint,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { isDemo, demoStore } from '../lib/demo';
import { timeOf } from '../lib/atbat';

interface UseFirestoreOptions {
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
  whereField?: string;
  whereValue?: string;
}

export function useFirestoreCollection<T extends { id: string }>(
  collectionName: string,
  options: UseFirestoreOptions = {}
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (isDemo()) {
      const read = () => {
        let items = demoStore.list(collectionName);
        if (options.whereField && options.whereValue) {
          items = items.filter(d => d[options.whereField!] === options.whereValue);
        }
        if (options.orderByField) {
          const dir = options.orderDirection === 'desc' ? -1 : 1;
          items.sort((a, b) => dir * (timeOf(a[options.orderByField!]) - timeOf(b[options.orderByField!])));
        }
        setData(items as unknown as T[]);
        setLoading(false);
      };
      read();
      return demoStore.subscribe(read);
    }

    if (!db) {
      setLoading(false);
      return;
    }

    setData([]);
    setLoading(true);

    const constraints: QueryConstraint[] = [];

    if (options.whereField && options.whereValue) {
      constraints.push(where(options.whereField, '==', options.whereValue));
    }

    if (options.orderByField) {
      constraints.push(orderBy(options.orderByField, options.orderDirection || 'asc'));
    }

    const q = query(collection(db, collectionName), ...constraints);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as T[];
        setData(items);
        setLoading(false);
      },
      (err) => {
        setError(err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [collectionName, options.orderByField, options.orderDirection, options.whereField, options.whereValue]);

  const add = async (item: Omit<T, 'id'>) => {
    if (isDemo()) return demoStore.add(collectionName, { ...item, createdAt: new Date() });
    if (!db) return null;
    // Optimistic update — show immediately, snapshot will confirm
    const tempId = `__temp_${Date.now()}`;
    setData(prev => [...prev, { ...item, id: tempId } as T]);
    const docRef = await addDoc(collection(db, collectionName), {
      ...item,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  };

  const remove = async (id: string) => {
    if (isDemo()) return demoStore.remove(collectionName, id);
    if (!db) return;
    await deleteDoc(doc(db, collectionName, id));
  };

  const update = async (id: string, fields: Partial<Omit<T, 'id'>>) => {
    if (isDemo()) return demoStore.update(collectionName, id, fields as Record<string, unknown>);
    if (!db) return;
    await updateDoc(doc(db, collectionName, id), fields as Record<string, unknown>);
  };

  return { data, loading, error, add, remove, update };
}
