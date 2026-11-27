'use client';

import { useState, useEffect } from 'react';
import {
  collection,
  query,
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
    // Sorted here rather than with a Firestore orderBy: where + orderBy on different fields needs
    // a composite index (this project has none), and Firestore rejects the whole query without it.
    const sortItems = (items: Record<string, unknown>[]) => {
      if (options.orderByField) {
        const dir = options.orderDirection === 'desc' ? -1 : 1;
        items.sort((a, b) => dir * (timeOf(a[options.orderByField!]) - timeOf(b[options.orderByField!])));
      }
      return items as unknown as T[];
    };

    if (isDemo()) {
      const read = () => {
        let items = demoStore.list(collectionName);
        if (options.whereField && options.whereValue) {
          items = items.filter(d => d[options.whereField!] === options.whereValue);
        }
        setData(sortItems(items));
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

    const q = query(collection(db, collectionName), ...constraints);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setData(sortItems(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))));
        setError(null);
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
    try {
      const docRef = await addDoc(collection(db, collectionName), {
        ...item,
        createdAt: Timestamp.now(),
      });
      return docRef.id;
    } catch (err) {
      setError(err as Error);
      return null;
    }
  };

  const remove = async (id: string) => {
    if (isDemo()) return demoStore.remove(collectionName, id);
    if (!db) return;
    try {
      await deleteDoc(doc(db, collectionName, id));
    } catch (err) {
      setError(err as Error);
    }
  };

  const update = async (id: string, fields: Partial<Omit<T, 'id'>>) => {
    if (isDemo()) return demoStore.update(collectionName, id, fields as Record<string, unknown>);
    if (!db) return;
    try {
      await updateDoc(doc(db, collectionName, id), fields as Record<string, unknown>);
    } catch (err) {
      setError(err as Error);
    }
  };

  return { data, loading, error, add, remove, update };
}
